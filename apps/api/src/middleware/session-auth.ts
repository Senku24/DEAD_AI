import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../app.js';
import { SessionService } from '../services/game/session-service.js';
import { ApiError } from './errors.js';

export const SESSION_COOKIE = 'da_session';

/**
 * Resolves the `da_session` cookie to its session, requires it to be the `:sessionId` in the
 * path, syncs the phase to the clock and exposes the result as `c.var.session`.
 */
export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) throw new ApiError('SESSION_NOT_FOUND');
  const service = new SessionService(c.get('deps'));
  const found = await service.findByToken(token);
  if (!found || found.id !== c.req.param('sessionId')) throw new ApiError('SESSION_NOT_FOUND');
  c.set('session', await service.syncPhase(found));
  await next();
};
