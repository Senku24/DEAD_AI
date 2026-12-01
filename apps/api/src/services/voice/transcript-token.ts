import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DEFAULT_TTL_SECONDS = 120;

const textDigest = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

const signDigest = (sessionId: string, digest: string, expMs: number, secret: string): string =>
  createHmac('sha256', secret).update(`${sessionId}|${digest}|${expMs}`).digest('base64url');

/**
 * Signs a short-lived, session- and transcript-bound token so voice turns can only submit
 * verbatim server-transcribed text (never tampered or replayed across sessions).
 */
export function signTranscriptToken(
  sessionId: string,
  text: string,
  secret: string,
  ttlSec = DEFAULT_TTL_SECONDS,
  now: Date = new Date(),
): { token: string; expiresAt: string } {
  const expMs = now.getTime() + ttlSec * 1000;
  const sig = signDigest(sessionId, textDigest(text), expMs, secret);
  return {
    token: `${expMs}.${sig}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export function verifyTranscriptToken(
  token: string,
  sessionId: string,
  text: string,
  secret: string,
  now: Date = new Date(),
): boolean {
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expMs = Number(token.slice(0, dot));
  const sig = token.slice(dot + 1);
  if (!Number.isFinite(expMs) || expMs <= now.getTime() || !sig) return false;
  const expected = signDigest(sessionId, textDigest(text), expMs, secret);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
