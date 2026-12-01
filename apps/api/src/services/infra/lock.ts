import { randomUUID } from 'node:crypto';
import { ApiError } from '../../middleware/errors.js';
import type { Kv } from './kv.js';

/** Runs `fn` while holding a TTL lock; rejects with RATE_LIMITED if it is already held. */
export async function withLock<T>(
  kv: Kv,
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const lockKey = `da-lock:${key}`;
  const token = randomUUID();
  if (!(await kv.setNx(lockKey, token, ttlMs))) {
    throw new ApiError('RATE_LIMITED', 'turn in progress');
  }
  try {
    return await fn();
  } finally {
    await kv.delIfEquals(lockKey, token);
  }
}
