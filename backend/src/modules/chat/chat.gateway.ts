import { Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { ChatTicketService } from './chat-ticket.service';
import { ChatService, type ChatMessageView } from './chat.service';
import { SendLimiter } from './chat.rules';

const MAX_SOCKETS_PER_USER = 5;

/** The same allow-list as main.ts (CORS_ORIGIN), read when each connection arrives. */
function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // non-browser clients; they still need a valid ticket
  if (process.env.NODE_ENV !== 'production') return true;
  const allowed = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
    : ['https://rajgirmarathon.com', 'https://www.rajgirmarathon.com'];
  return allowed.includes(origin);
}

interface SocketData {
  userId?: string;
}

/**
 * Live delivery only. Messages are saved by ChatService first; this gateway then pushes them to the people
 * subscribed to the channel's room. Authentication is a 60-second ticket from ChatTicketService (the global
 * HTTP auth guard does not run for sockets).
 */
@WebSocketGateway({
  namespace: '/chat',
  maxHttpBufferSize: 4096,
  cors: {
    origin: (origin: string | undefined, cb: (err: Error | null, ok?: boolean) => void) => cb(null, originAllowed(origin)),
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy {
  private readonly logger = new Logger(ChatGateway.name);
  private readonly limiter = new SendLimiter(20, 30_000);
  /** Typing signals are cheap but frequent: a separate, looser limit so they never use up the message allowance. */
  private readonly typingLimiter = new SendLimiter(30, 10_000);
  private readonly sweeper = setInterval(() => {
    this.limiter.sweep();
    this.typingLimiter.sweep();
  }, 60_000);

  @WebSocketServer() private server!: Namespace;

  constructor(
    private readonly tickets: ChatTicketService,
    private readonly chat: ChatService,
  ) {
    this.sweeper.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const auth = client.handshake.auth as { ticket?: unknown } | undefined;
      const userId = this.tickets.verify(auth?.ticket);
      if (!userId) return this.reject(client, 'unauthorized');

      const open = await this.server.in(`user:${userId}`).fetchSockets();
      if (open.length >= MAX_SOCKETS_PER_USER) return this.reject(client, 'too_many_connections');

      const channelIds = await this.chat.visibleChannelIds(userId); // also rejects suspended accounts
      (client.data as SocketData).userId = userId;
      await client.join([`user:${userId}`, ...channelIds.map((id) => `ch:${id}`)]);
      client.emit('ready', { channels: channelIds.length });
      // First tab/device for this person: tell the people they chat with that they are online.
      if (open.length === 0) await this.announcePresence(userId, true);
    } catch (e) {
      this.logger.debug(`Rejected chat connection: ${(e as Error).message}`);
      this.reject(client, 'unauthorized');
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const userId = (client.data as SocketData).userId;
    if (!userId) return;
    try {
      const remaining = (await this.server.in(`user:${userId}`).fetchSockets()).filter((s) => s.id !== client.id);
      if (remaining.length === 0) await this.announcePresence(userId, false);
    } catch (e) {
      this.logger.debug(`Presence update failed: ${(e as Error).message}`);
    }
  }

  /** Tells the people this person has a direct chat with that they came online or went offline. */
  private async announcePresence(userId: string, online: boolean): Promise<void> {
    const peers = await this.chat.directPeerIds(userId);
    for (const peer of peers) this.server.to(`user:${peer}`).emit('presence:update', { userId, online });
  }

  private reject(client: Socket, reason: string): void {
    client.emit('chat:error', { code: reason });
    client.disconnect(true);
  }

  /** Client -> server. Replies through the acknowledgement: { ok: true, message } or { ok: false, error }. */
  @SubscribeMessage('message:send')
  async onSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { channelId?: unknown; body?: unknown; replyToId?: unknown },
  ): Promise<{ ok: true; message: ChatMessageView } | { ok: false; error: string }> {
    const userId = (client.data as SocketData).userId;
    if (!userId) return { ok: false, error: 'Please reconnect.' };
    if (typeof payload?.channelId !== 'string') return { ok: false, error: 'Unknown conversation.' };
    if (!this.limiter.allow(userId)) return { ok: false, error: 'You are sending messages too fast. Wait a moment.' };
    try {
      const message = await this.chat.send(userId, payload.channelId, payload.body, payload.replyToId);
      this.server.to(`ch:${message.channelId}`).emit('message:new', message);
      return { ok: true, message };
    } catch (e) {
      const status = (e as { status?: number }).status;
      // Rule violations carry a readable message; anything unexpected stays generic.
      return { ok: false, error: status && status < 500 ? (e as Error).message : 'Could not send the message. Try again.' };
    }
  }

  /** Which of my direct-chat partners are online right now. Answered only for people I actually chat with. */
  @SubscribeMessage('presence:query')
  async onPresenceQuery(@ConnectedSocket() client: Socket): Promise<{ online: string[] }> {
    const userId = (client.data as SocketData).userId;
    if (!userId) return { online: [] };
    const peers = await this.chat.directPeerIds(userId);
    const online: string[] = [];
    for (const peer of peers) {
      if ((await this.server.in(`user:${peer}`).fetchSockets()).length > 0) online.push(peer);
    }
    return { online };
  }

  /** "X is typing": passed on to the other people in the same conversation room. Never saved. */
  @SubscribeMessage('typing')
  onTyping(@ConnectedSocket() client: Socket, @MessageBody() payload: { channelId?: unknown; typing?: unknown }): void {
    const userId = (client.data as SocketData).userId;
    if (!userId || typeof payload?.channelId !== 'string') return;
    const room = `ch:${payload.channelId}`;
    if (!client.rooms.has(room) || !this.typingLimiter.allow(userId)) return;
    client.to(room).emit('typing', { channelId: payload.channelId, userId, typing: payload.typing === true });
  }

  /** Disconnects every open connection of a person (their account was suspended). */
  kick(userId: string): void {
    this.server?.in(`user:${userId}`).disconnectSockets(true);
  }

  /** Called by the REST controller. */
  broadcast(channelId: string, event: string, payload: unknown): void {
    this.server?.to(`ch:${channelId}`).emit(event, payload);
  }

  /** Puts the sockets of these people into a (new) channel room and tells them about it. */
  async subscribe(userIds: string[], channelId: string): Promise<void> {
    for (const id of userIds) {
      this.server?.in(`user:${id}`).socketsJoin(`ch:${channelId}`);
      this.server?.to(`user:${id}`).emit('channel:new', { channelId });
    }
  }

  /** The opposite of subscribe: these people left (or were removed from) the channel, so stop delivering to them. */
  async unsubscribe(userIds: string[], channelId: string): Promise<void> {
    for (const id of userIds) {
      this.server?.in(`user:${id}`).socketsLeave(`ch:${channelId}`);
      this.server?.to(`user:${id}`).emit('channel:removed', { channelId });
    }
  }

  /** A small "something changed" signal for one person's open pages (e.g. a new join request). */
  notifyUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }
}
