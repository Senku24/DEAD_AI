import { Hono } from 'hono';
import { PresentClueRequestSchema } from '@dead-air/shared';
import type { AppEnv } from '../app.js';
import { requireCsrf } from '../middleware/csrf.js';
import { ApiError } from '../middleware/errors.js';
import { requireSession } from '../middleware/session-auth.js';
import { EvidenceService } from '../services/evidence/evidence-service.js';

export const evidenceRoutes = new Hono<AppEnv>().post(
  '/sessions/:sessionId/characters/:cid/present-clue',
  requireCsrf,
  requireSession,
  async (c) => {
    const parsed = PresentClueRequestSchema.safeParse(await c.req.json());
    if (!parsed.success) throw new ApiError('INVALID_REQUEST', 'Invalid clue presentation request');
    const result = await new EvidenceService(c.get('deps')).presentClue(
      c.get('session'),
      c.req.param('cid'),
      parsed.data.clueId,
    );
    return c.json(result);
  },
);
