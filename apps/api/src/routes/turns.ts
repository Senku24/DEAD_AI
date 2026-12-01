import { Hono } from 'hono';
import { TurnRequestSchema } from '@dead-air/shared';
import type { AppEnv } from '../app.js';
import { requireCsrf } from '../middleware/csrf.js';
import { ApiError } from '../middleware/errors.js';
import { requireSession } from '../middleware/session-auth.js';
import { TurnService } from '../services/characters/turn-service.js';

export const turnRoutes = new Hono<AppEnv>().post(
  '/sessions/:sessionId/characters/:cid/turns',
  requireCsrf,
  requireSession,
  async (c) => {
    const parsed = TurnRequestSchema.safeParse(await c.req.json());
    if (!parsed.success) throw new ApiError('INVALID_REQUEST', 'Invalid turn request');
    const result = await new TurnService(c.get('deps')).run(
      c.get('session'),
      c.req.param('cid'),
      parsed.data,
      parsed.data.mode,
    );
    return c.json(result);
  },
);
