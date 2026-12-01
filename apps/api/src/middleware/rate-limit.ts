import type { Context, MiddlewareHandler } from 'hono';
import type { Kv } from '../services/infra/kv.js';
import { rateLimit } from '../services/infra/rate-limiter.js';

export interface RateLimitOptions {
  kv: Kv;
  key: (c: Context) => string;
  limit: number;
  windowSec: number;
}

/** Throws ApiError RATE_LIMITED (handled by the app's error handler) when the key exceeds its window quota. */
export function rateLimitMiddleware(opts: RateLimitOptions): MiddlewareHandler {
  return async (c, next) => {
    await rateLimit(opts.kv, opts.key(c), opts.limit, opts.windowSec);
    await next();
  };
}
