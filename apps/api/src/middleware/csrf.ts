import { timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../app.js';
import { ApiError } from './errors.js';

export const CSRF_COOKIE = 'da_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const reject = () => new ApiError('INVALID_REQUEST', 'CSRF check failed', { status: 403 });

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** `Origin` must be allowlisted; when absent the `Referer` origin is used; neither → reject. */
export function assertAllowedOrigin(c: Context<AppEnv>): void {
  const allowed = c.get('deps').config.allowedOrigins;
  const origin = c.req.header('origin');
  const referer = c.req.header('referer');
  const candidate = origin !== undefined ? origin : referer ? originOf(referer) : null;
  if (candidate === null || !allowed.includes(candidate)) throw reject();
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Origin-only check, for session creation (no CSRF cookie exists yet). */
export const requireOrigin: MiddlewareHandler<AppEnv> = async (c, next) => {
  assertAllowedOrigin(c);
  await next();
};

/** Double-submit cookie (`da_csrf` vs `x-csrf-token`) plus the Origin allowlist. */
export const requireCsrf: MiddlewareHandler<AppEnv> = async (c, next) => {
  assertAllowedOrigin(c);
  const cookie = getCookie(c, CSRF_COOKIE);
  const header = c.req.header(CSRF_HEADER);
  if (!cookie || !header || !safeEqual(cookie, header)) throw reject();
  await next();
};
