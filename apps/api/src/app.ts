import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { GameSession } from '../generated/prisma/client.js';
import type { AppConfig } from './config/env.js';
import type { PrismaClient } from './db/client.js';
import type { Logger } from './logger.js';
import { ApiError, errorHandler, notFoundHandler } from './middleware/errors.js';
import { requestId } from './middleware/request-id.js';
import type { LlmProvider } from './providers/llm/types.js';
import type { SpeechToTextProvider } from './providers/speech-to-text/types.js';
import type { TextToSpeechProvider } from './providers/text-to-speech/types.js';
import { accusationRoutes } from './routes/accusation.js';
import { eventRoutes } from './routes/events.js';
import { evidenceRoutes } from './routes/evidence.js';
import { healthRoutes } from './routes/health.js';
import { sessionRoutes } from './routes/sessions.js';
import { turnRoutes } from './routes/turns.js';
import { voiceRoutes } from './routes/voice.js';
import type { EventBus } from './services/infra/event-bus.js';
import type { ClientIpResolver } from './services/infra/client-ip.js';
import type { Kv } from './services/infra/kv.js';

export interface AppDeps {
  config: AppConfig;
  prisma: PrismaClient;
  kv: Kv;
  llm: LlmProvider;
  stt: SpeechToTextProvider | null;
  tts: TextToSpeechProvider | null;
  bus: EventBus;
  logger: Logger;
  now: () => Date;
  /** Runtime-specific connection address lookup (Bun in server.ts); absent in tests. */
  getClientIp?: ClientIpResolver;
  /** SSE timer overrides (tests); defaults are 5s clock / 15s ping. */
  sse?: { clockIntervalMs?: number; pingIntervalMs?: number };
}

export type AppEnv = { Variables: { deps: AppDeps; requestId: string; session: GameSession } };

export const JSON_BODY_LIMIT_BYTES = 16 * 1024;
export const AUDIO_BODY_LIMIT_BYTES = 2 * 1024 * 1024;
const TRANSCRIPTION_PATH = /^\/v1\/sessions\/[^/]+\/voice\/transcription$/;

const jsonLimit = bodyLimit({
  maxSize: JSON_BODY_LIMIT_BYTES,
  onError: () => {
    throw new ApiError('INVALID_REQUEST', 'Request body too large', { status: 413 });
  },
});
const audioLimit = bodyLimit({
  maxSize: AUDIO_BODY_LIMIT_BYTES,
  onError: () => {
    throw new ApiError('INVALID_REQUEST', 'Request body too large', { status: 413 });
  },
});

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const allowed = new Set(deps.config.allowedOrigins);

  app.use('*', requestId);
  app.use('*', async (c, next) => {
    c.set('deps', deps);
    const started = performance.now();
    await next();
    deps.logger.info(
      {
        req: { method: c.req.method, path: c.req.path },
        status: c.res.status,
        ms: Math.round(performance.now() - started),
        requestId: c.get('requestId'),
      },
      'request',
    );
  });
  app.use(
    '*',
    cors({
      origin: (origin) => (allowed.has(origin) ? origin : null),
      credentials: true,
      allowHeaders: ['content-type', 'x-csrf-token', 'x-request-id'],
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      exposeHeaders: ['x-request-id'],
      maxAge: 600,
    }),
  );
  app.use('*', (c, next) =>
    TRANSCRIPTION_PATH.test(c.req.path) ? audioLimit(c, next) : jsonLimit(c, next),
  );

  app.route('/v1', healthRoutes);
  app.route('/v1', sessionRoutes);
  app.route('/v1', eventRoutes);
  app.route('/v1', turnRoutes);
  app.route('/v1', evidenceRoutes);
  app.route('/v1', accusationRoutes);
  app.route('/v1', voiceRoutes);

  app.onError(errorHandler);
  app.notFound(notFoundHandler);
  return app;
}
