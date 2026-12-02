'use client';

import { SessionEventSchema, type SessionEvent } from '@dead-air/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { eventsUrl } from '@/lib/api-client';
import { useGame } from '@/lib/game-store';

/** Reconnect delays after consecutive failures; the last value repeats. */
export const RECONNECT_BACKOFF_MS = [1000, 2000, 5000, 10000] as const;

const EVENT_TYPES: SessionEvent['type'][] = [
  'session.clock',
  'phase.changed',
  'clue.discovered',
  'session.expired',
];

export type ConnectionState = 'connecting' | 'open' | 'reconnecting';

export interface SessionEvents {
  state: ConnectionState;
  connected: boolean;
  /** Retry immediately instead of waiting out the current backoff. */
  reconnect: () => void;
}

function handle(event: SessionEvent): void {
  const game = useGame.getState();
  switch (event.type) {
    case 'session.clock': {
      const before = game.state?.phase;
      game.applyClock(event);
      if (before && before !== event.phase) void game.refreshState();
      break;
    }
    case 'phase.changed':
      // Patch only the phase: `setState` would recompute the clock offset from a stale serverNow.
      if (game.state && game.state.phase !== event.phase) {
        useGame.setState({ state: { ...game.state, phase: event.phase } });
      }
      void game.refreshState();
      break;
    case 'clue.discovered':
      game.addClues([event.clue]);
      break;
    case 'session.expired':
      void game.refreshState();
      break;
  }
}

/**
 * Subscribes to the session's server-sent events (`/v1/sessions/:id/events`). On error the stream
 * is closed and reopened with backoff (1s → 2s → 5s → 10s cap); after a reconnect the full state
 * is re-read so nothing missed while offline is lost.
 */
export function useSessionEvents(sessionId: string | null): SessionEvents {
  const [state, setState] = useState<ConnectionState>('connecting');
  const reconnectRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!sessionId) return;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let disposed = false;

    const onMessage = (message: Event) => {
      if (!(message instanceof MessageEvent) || typeof message.data !== 'string') return;
      let raw: unknown;
      try {
        raw = JSON.parse(message.data);
      } catch {
        return;
      }
      const parsed = SessionEventSchema.safeParse(raw);
      if (parsed.success) handle(parsed.data);
    };

    const connect = () => {
      if (disposed) return;
      const es = new EventSource(eventsUrl(sessionId), { withCredentials: true });
      source = es;
      es.onopen = () => {
        const recovered = failures > 0;
        failures = 0;
        setState('open');
        if (recovered) void useGame.getState().refreshState();
      };
      es.onerror = () => {
        es.close();
        if (source !== es || disposed) return;
        source = null;
        setState('reconnecting');
        const delay =
          RECONNECT_BACKOFF_MS[Math.min(failures, RECONNECT_BACKOFF_MS.length - 1)] ?? 10000;
        failures += 1;
        timer = setTimeout(connect, delay);
      };
      for (const type of EVENT_TYPES) es.addEventListener(type, onMessage);
    };

    reconnectRef.current = () => {
      if (disposed) return;
      clearTimeout(timer);
      source?.close();
      source = null;
      failures = Math.max(failures, 1);
      connect();
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      source?.close();
      source = null;
      reconnectRef.current = () => undefined;
    };
  }, [sessionId]);

  const reconnect = useCallback(() => reconnectRef.current(), []);
  return { state, connected: state === 'open', reconnect };
}
