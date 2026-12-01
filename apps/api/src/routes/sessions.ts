import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { CreateSessionRequestSchema } from '@dead-air/shared';
import type { AppEnv } from '../app.js';
import { CSRF_COOKIE, requireCsrf, requireOrigin } from '../middleware/csrf.js';
import { ApiError } from '../middleware/errors.js';
import { SESSION_COOKIE, requireSession } from '../middleware/session-auth.js';
import { SessionService } from '../services/game/session-service.js';
import { resolveClientIp } from '../services/infra/client-ip.js';

function cookieOptions(c: Context<AppEnv>, httpOnly: boolean) {
  const { config } = c.get('deps');
  return {
    httpOnly,
    sameSite: 'Lax' as const,
    path: '/',
    secure: config.nodeEnv === 'production',
  };
}

const serviceFor = (c: Context<AppEnv>): SessionService => new SessionService(c.get('deps'));

export const sessionRoutes = new Hono<AppEnv>()
  .post('/sessions', requireOrigin, async (c) => {
    const deps = c.get('deps');
    const parsed = CreateSessionRequestSchema.safeParse(await c.req.json());
    if (!parsed.success) throw new ApiError('INVALID_REQUEST', 'Invalid session request');

    const service = serviceFor(c);
    const { session, token, csrf } = await service.create({
      ip: resolveClientIp(c, deps.config, deps.getClientIp),
      request: parsed.data,
      previousToken: getCookie(c, SESSION_COOKIE),
    });

    const maxAge = deps.config.retentionHours * 3600;
    setCookie(c, SESSION_COOKIE, token, { ...cookieOptions(c, true), maxAge });
    setCookie(c, CSRF_COOKIE, csrf, { ...cookieOptions(c, false), maxAge });
    return c.json(service.createResponse(session), 201);
  })
  .get('/sessions/current', async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (!token) throw new ApiError('SESSION_NOT_FOUND');
    const service = serviceFor(c);
    const found = await service.findByToken(token);
    if (!found) throw new ApiError('SESSION_NOT_FOUND');
    const session = await service.syncPhase(found);
    const resumable =
      session.status === 'ACTIVE' || session.phase === 'REVEAL' || session.phase === 'EXPIRED';
    if (!resumable) throw new ApiError('SESSION_NOT_FOUND');
    return c.json({ sessionId: session.id, phase: session.phase });
  })
  .post('/sessions/:sessionId/start', requireCsrf, requireSession, async (c) => {
    return c.json(await serviceFor(c).start(c.get('session')));
  })
  .get('/sessions/:sessionId/state', requireSession, async (c) => {
    return c.json(await serviceFor(c).getState(c.get('session')));
  })
  .get('/sessions/:sessionId/characters/:cid/messages', requireSession, async (c) => {
    return c.json(await serviceFor(c).listMessages(c.get('session'), c.req.param('cid')));
  })
  .delete('/sessions/:sessionId', requireCsrf, requireSession, async (c) => {
    await serviceFor(c).delete(c.get('session'));
    deleteCookie(c, SESSION_COOKIE, cookieOptions(c, true));
    deleteCookie(c, CSRF_COOKIE, cookieOptions(c, false));
    return c.body(null, 204);
  });
