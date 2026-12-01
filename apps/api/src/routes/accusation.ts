import { Hono, type Context } from 'hono';
import { AccusationRequestSchema } from '@dead-air/shared';
import type { AppEnv } from '../app.js';
import { requireCsrf } from '../middleware/csrf.js';
import { ApiError } from '../middleware/errors.js';
import { requireSession } from '../middleware/session-auth.js';
import { AccusationService } from '../services/game/accusation-service.js';

const serviceFor = (c: Context<AppEnv>) => new AccusationService(c.get('deps'));

export const accusationRoutes = new Hono<AppEnv>()
  .post('/sessions/:sessionId/accusation', requireCsrf, requireSession, async (c) => {
    const parsed = AccusationRequestSchema.safeParse(await c.req.json());
    if (!parsed.success) throw new ApiError('INVALID_REQUEST', 'Invalid accusation request');
    return c.json(await serviceFor(c).accuse(c.get('session'), parsed.data.suspectId));
  })
  .post('/sessions/:sessionId/complete', requireCsrf, requireSession, async (c) => {
    return c.json(await serviceFor(c).complete(c.get('session')));
  })
  .get('/sessions/:sessionId/transcripts', requireSession, async (c) => {
    return c.json(await serviceFor(c).transcripts(c.get('session')));
  })
  .get('/sessions/:sessionId/reveal', requireSession, async (c) => {
    return c.json(await serviceFor(c).getReveal(c.get('session')));
  });
