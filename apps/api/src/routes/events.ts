import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { SessionEvent } from '@dead-air/shared';
import type { GameSession } from '../../generated/prisma/client.js';
import type { AppEnv } from '../app.js';
import { requireSession } from '../middleware/session-auth.js';
import { computePhase } from '../services/game/clock.js';
import { SessionService } from '../services/game/session-service.js';

export const DEFAULT_CLOCK_INTERVAL_MS = 5_000;
export const DEFAULT_PING_INTERVAL_MS = 15_000;

function clockEvent(session: GameSession, now: Date): SessionEvent {
  const state = computePhase(session, now);
  return {
    type: 'session.clock',
    serverNow: now.toISOString(),
    phase: state.phase,
    phaseEndsAt: state.phaseEndsAt?.toISOString() ?? null,
    deadlineAt: state.deadlineAt?.toISOString() ?? null,
    remainingSeconds: state.remainingSeconds,
  };
}

/**
 * Per-session server-sent events. Auth and phase sync come from `requireSession`; the stream then
 * pushes `session.clock` immediately and on an interval (re-syncing the phase so expiry is
 * detected and published), forwards bus events and sends `: ping` keep-alives.
 * V1 limit: the bus is in-process, so this only works with a single API instance.
 */
export const eventRoutes = new Hono<AppEnv>().get(
  '/sessions/:sessionId/events',
  requireSession,
  (c) => {
    const deps = c.get('deps');
    const service = new SessionService(deps);
    const clockMs = deps.sse?.clockIntervalMs ?? DEFAULT_CLOCK_INTERVAL_MS;
    const pingMs = deps.sse?.pingIntervalMs ?? DEFAULT_PING_INTERVAL_MS;
    let session = c.get('session');

    return streamSSE(c, async (stream) => {
      const send = (e: SessionEvent) =>
        stream.writeSSE({ event: e.type, data: JSON.stringify(e) }).catch(() => undefined);

      const unsubscribe = deps.bus.subscribe(session.id, (e) => void send(e));
      let ticking = false;
      const tick = async () => {
        if (ticking) return;
        ticking = true;
        try {
          session = await service.syncPhase(session);
          await send(clockEvent(session, deps.now()));
        } catch (err) {
          deps.logger.warn({ err, sessionId: session.id }, 'sse clock tick failed');
        } finally {
          ticking = false;
        }
      };
      const clockTimer = setInterval(() => void tick(), clockMs);
      const pingTimer = setInterval(
        () => void stream.write(': ping\n\n').catch(() => undefined),
        pingMs,
      );

      const closed = new Promise<void>((resolve) => {
        stream.onAbort(() => {
          clearInterval(clockTimer);
          clearInterval(pingTimer);
          unsubscribe();
          resolve();
        });
      });

      await send(clockEvent(session, deps.now()));
      await closed;
    });
  },
);
