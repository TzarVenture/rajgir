import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const TICKET_TTL_MS = 60_000;

/**
 * Short-lived proof of sign-in for the chat WebSocket. The browser never holds the Supabase token (it lives
 * in an httpOnly cookie), so the Next.js server asks for a ticket on the user's behalf; the socket presents
 * it once at connect time. A ticket is `<base64url({uid,exp})>.<HMAC-SHA256>` and is valid for 60 seconds.
 */
@Injectable()
export class ChatTicketService {
  private readonly logger = new Logger(ChatTicketService.name);
  private readonly secret: string | null;

  constructor() {
    const configured = process.env.CHAT_TICKET_SECRET?.trim();
    if (configured && configured.length >= 16) {
      this.secret = configured;
    } else if (process.env.NODE_ENV === 'production') {
      this.secret = null;
      this.logger.warn('CHAT_TICKET_SECRET is missing or shorter than 16 characters: live chat is switched off.');
    } else {
      // Development convenience only: a random secret that changes on every restart.
      this.secret = randomBytes(32).toString('hex');
    }
  }

  get enabled(): boolean {
    return this.secret !== null;
  }

  issue(userId: string, now = Date.now()): { ticket: string; expiresAt: number } {
    if (!this.secret) throw new ServiceUnavailableException('Chat is not available right now.');
    const expiresAt = now + TICKET_TTL_MS;
    const payload = Buffer.from(JSON.stringify({ uid: userId, exp: expiresAt })).toString('base64url');
    return { ticket: `${payload}.${this.sign(payload)}`, expiresAt };
  }

  /** The user id the ticket was issued to, or null if it is forged, malformed or expired. */
  verify(ticket: unknown, now = Date.now()): string | null {
    if (!this.secret || typeof ticket !== 'string' || ticket.length > 512) return null;
    const [payload, signature, extra] = ticket.split('.');
    if (!payload || !signature || extra !== undefined) return null;
    const expected = Buffer.from(this.sign(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid?: unknown; exp?: unknown };
      if (typeof data.uid !== 'string' || typeof data.exp !== 'number' || data.exp < now) return null;
      return data.uid;
    } catch {
      return null;
    }
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.secret as string).update(payload).digest('base64url');
  }
}
