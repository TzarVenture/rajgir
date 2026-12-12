import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthContext, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { ChatTicketService } from './chat-ticket.service';
import { BlockDto, ChannelRefDto, MessagesQueryDto, OpenDirectDto, PeopleQueryDto, ReportChatDto } from './dto/chat.dto';

/** Live chat REST API (history, channels, direct messages). New messages travel over the /chat WebSocket. */
@ApiTags('Chat')
@ApiBearerAuth()
@Controller('chat')
export class ChatController {
  constructor(
    private readonly chat: ChatService,
    private readonly tickets: ChatTicketService,
    private readonly gateway: ChatGateway,
  ) {}

  @Post('ticket')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Short-lived ticket for opening the chat WebSocket' })
  async ticket(@CurrentUser() auth: AuthContext) {
    await this.chat.actor(auth.dbUser.id); // refuses accounts that may not chat
    return this.tickets.issue(auth.dbUser.id);
  }

  @Get('channels')
  @ApiOperation({ summary: 'Channels I can read and my direct chats, with unread counts' })
  channels(@CurrentUser() auth: AuthContext) {
    return this.chat.listChannels(auth.dbUser.id);
  }

  @Get('channels/:id/messages')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Messages of a channel or direct chat, newest page first (use ?before=<message id> for older)' })
  messages(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Query() query: MessagesQueryDto) {
    return this.chat.messages(auth.dbUser.id, id, query.before);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Mark a conversation as read' })
  async read(@CurrentUser() auth: AuthContext, @Body() dto: ChannelRefDto) {
    const { readAt, direct } = await this.chat.markRead(auth.dbUser.id, dto.channelId);
    // Read receipts: the other person's screen turns the ticks blue. Direct chats only.
    if (direct) this.gateway.broadcast(dto.channelId, 'channel:read', { channelId: dto.channelId, userId: auth.dbUser.id, readAt: readAt.toISOString() });
  }

  @Get('unread')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Total unread messages (for the badge on the Chat menu)' })
  unread(@CurrentUser() auth: AuthContext) {
    return this.chat.unreadTotal(auth.dbUser.id);
  }

  @Post('channels/:id/clear')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Clear a direct chat for me (the other person keeps their copy)' })
  async clear(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.chat.clearChat(auth.dbUser.id, id);
  }

  @Post('channels/:id/report')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Report the other person in a direct chat, or a member of a community chat (the latest messages are saved as evidence)' })
  report(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportChatDto) {
    return this.chat.report(auth.dbUser.id, id, dto.reason, dto.description, dto.reportedUserId);
  }

  @Post('direct')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Open (or create) a private chat with another person' })
  async direct(@CurrentUser() auth: AuthContext, @Body() dto: OpenDirectDto) {
    const { channelId, created } = await this.chat.openDirect(auth.dbUser.id, dto.userId);
    if (created) await this.gateway.subscribe([auth.dbUser.id, dto.userId], channelId);
    return { channelId };
  }

  @Get('people')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Find people by name to start a direct chat (names only)' })
  people(@CurrentUser() auth: AuthContext, @Query() query: PeopleQueryDto) {
    return this.chat.searchPeople(auth.dbUser.id, query.q);
  }

  @Post('blocks')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Block a person from messaging me' })
  async block(@CurrentUser() auth: AuthContext, @Body() dto: BlockDto) {
    await this.chat.block(auth.dbUser.id, dto.userId);
  }

  @Get('blocks')
  @ApiOperation({ summary: 'People I have blocked' })
  blocked(@CurrentUser() auth: AuthContext) {
    return this.chat.blockedPeople(auth.dbUser.id);
  }

  @Delete('blocks/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unblock a person' })
  async unblock(@CurrentUser() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string) {
    await this.chat.unblock(auth.dbUser.id, userId);
  }

  @Delete('messages/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Remove my message (staff can remove any)' })
  async remove(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    const { channelId, messageId } = await this.chat.remove(auth.dbUser.id, id);
    this.gateway.broadcast(channelId, 'message:deleted', { channelId, messageId });
  }
}
