import type { ThrottlerOptions } from '@nestjs/throttler';
import { clientIpOf } from '../http/client-ip';

/**
 * Rate limits, in two layers (the usual production setup for an API used from phones on shared networks):
 *
 *  1. "default": per signed-in person. Many volunteers or runners on one mobile network or venue Wi-Fi share a
 *     single public IP (carrier NAT), so limiting by IP alone would block a whole crowd at peak time. A request
 *     that carries a session token is counted against that person; one without a token against its IP.
 *     Routes with @Throttle({ default: ... }) (sign-in, sign-up...) tighten this layer.
 *  2. "ip": a much higher ceiling per IP. Bounds anyone who sends made-up tokens to get a fresh bucket each time.
 *
 * The token is only read to pick a bucket, never trusted: SupabaseAuthGuard verifies it right after this guard.
 */

type RequestLike = Parameters<typeof clientIpOf>[0];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The `sub` (user id) inside a bearer JWT, without verifying it. Null when there is no well-formed token. */
export function tokenSubject(req: RequestLike): string | null {
  const raw = req.headers?.authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const token = value?.startsWith('Bearer ') ? value.slice(7).trim() : '';
  const payload = token.split('.')[1];
  if (!payload || payload.length > 4096) return null;
  try {
    const sub = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))?.sub;
    return typeof sub === 'string' && UUID.test(sub) ? sub.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Bucket for the per-person layer: the signed-in user, or the IP when signed out. */
export function personTracker(req: RequestLike): string {
  const sub = tokenSubject(req);
  return sub ? `user:${sub}` : `ip:${clientIpOf(req)}`;
}

/** Bucket for the per-network ceiling. */
export function networkTracker(req: RequestLike): string {
  return `ip:${clientIpOf(req)}`;
}

function positive(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Throttlers for ThrottlerModule.forRoot. RATE_LIMIT_PER_USER / RATE_LIMIT_PER_IP (requests a minute) override. */
export function rateLimits(env: NodeJS.ProcessEnv = process.env): ThrottlerOptions[] {
  return [
    { name: 'default', ttl: 60_000, limit: positive(env.RATE_LIMIT_PER_USER, 120), getTracker: (req) => personTracker(req) },
    { name: 'ip', ttl: 60_000, limit: positive(env.RATE_LIMIT_PER_IP, 1500), getTracker: (req) => networkTracker(req) },
  ];
}
