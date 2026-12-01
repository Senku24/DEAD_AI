import { ApiError } from '../../middleware/errors.js';
import type { Kv } from './kv.js';

/** Fixed-window limiter: throws RATE_LIMITED once `limit` calls were made within `windowSec`. */
export async function rateLimit(
  kv: Kv,
  key: string,
  limit: number,
  windowSec: number,
): Promise<void> {
  const count = await kv.incrWithTtl(`rl:${key}`, windowSec);
  if (count > limit) throw new ApiError('RATE_LIMITED', 'rate limit exceeded');
}
