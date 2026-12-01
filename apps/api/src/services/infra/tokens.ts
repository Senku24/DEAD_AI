import { createHmac, randomBytes } from 'node:crypto';

/** 32 random bytes, base64url: the opaque value stored in the `da_session` / `da_csrf` cookies. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/** HMAC-SHA256 hex digest; only the digest is persisted, never the raw session token. */
export function hashToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}

/** Keyed hash of a client IP; domain-separated from session tokens so digests never collide. */
export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(`ip:${ip}`).digest('hex');
}
