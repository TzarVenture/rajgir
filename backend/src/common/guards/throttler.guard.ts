import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { clientIpOf } from '../http/client-ip';

/**
 * Rate limiting. The throttlers in rate-limit.ts pick their own buckets (per person, per network); this
 * fallback tracker is the real visitor IP.
 *
 * Every browser request reaches this API through the Next.js server, so without this all visitors
 * would share the Next.js server's bucket (one busy minute would throttle everybody, including
 * session checks). See common/http/client-ip.ts for when a forwarded IP is believed.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  /** HTTP only: WebSocket gateways (chat) apply their own per-user limits and have no HTTP response to throttle. */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    return super.canActivate(context);
  }

  protected async getTracker(req: Record<string, any>): Promise<string> {
    return clientIpOf(req);
  }
}
