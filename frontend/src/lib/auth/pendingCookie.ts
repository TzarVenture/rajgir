import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { PendingAccount } from "@/lib/auth/cookie";

/**
 * The staged sign-up cookie (server-only). It holds the chosen password until the account is created, so it is
 * encrypted and authenticated (AES-256-GCM): the browser can neither read nor change it.
 *
 * The key comes from INTERNAL_API_SECRET. Without it a random key is made per server process, so a restart
 * only means that half-finished sign-ups start again.
 */
const MAX_AGE_MS = 4 * 60 * 60 * 1000;

const shared = globalThis as { rajgirPendingKey?: Buffer };

function key(): Buffer {
  const secret = process.env.INTERNAL_API_SECRET?.trim();
  if (secret) return createHash("sha256").update(`pending-registration:${secret}`).digest();
  return (shared.rajgirPendingKey ??= randomBytes(32));
}

export function encodePendingRegistration(account: PendingAccount): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(account), "utf-8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function decodePendingRegistration(raw: string | undefined | null): PendingAccount | null {
  if (!raw) return null;
  try {
    const bytes = Buffer.from(raw, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    const parsed = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf-8"));
    if (
      typeof parsed.firstName !== "string" ||
      typeof parsed.lastName !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.mobile !== "string" ||
      typeof parsed.password !== "string"
    ) {
      return null;
    }
    if (typeof parsed.createdAt === "number" && Date.now() - parsed.createdAt > MAX_AGE_MS) return null;
    return parsed as PendingAccount;
  } catch {
    return null;
  }
}
