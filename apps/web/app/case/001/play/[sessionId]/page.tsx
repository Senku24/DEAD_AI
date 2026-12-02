'use client';

import { COPY } from '@dead-air/shared';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PhaseRouter } from '@/components/game/PhaseRouter';
import { Button, Eyebrow, Panel } from '@/components/ui';
import { useSessionEvents } from '@/hooks/use-session-events';
import { api, ApiClientError } from '@/lib/api-client';
import { useGame } from '@/lib/game-store';

type Load = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error' };

const noSession = (err: unknown) =>
  err instanceof ApiClientError &&
  (err.code === 'SESSION_NOT_FOUND' || err.status === 404 || err.status === 401);

/** Screen 03 (PRD §7.4): the investigation. Verifies the session cookie matches the URL first. */
export default function PlayPage() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = params.sessionId;
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });

  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const current = await api.currentSession();
        if (cancelled) return;
        if (current.sessionId !== sessionId) {
          routerRef.current.replace('/');
          return;
        }
        if (current.phase === 'BRIEFING') {
          routerRef.current.replace('/case/001/briefing');
          return;
        }
        const state = await api.state(sessionId);
        if (cancelled) return;
        const game = useGame.getState();
        if (game.state?.sessionId !== state.sessionId) game.reset();
        useGame.getState().setState(state);
        setLoad({ kind: 'ready' });
      } catch (err) {
        if (cancelled) return;
        if (noSession(err)) routerRef.current.replace('/');
        else setLoad({ kind: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, attempt]);

  const events = useSessionEvents(load.kind === 'ready' ? sessionId : null);

  if (load.kind === 'ready') return <PhaseRouter sessionId={sessionId} events={events} />;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-950 px-4 text-bone-100">
      {load.kind === 'loading' ? (
        <p role="status" className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
          Opening the listening room…
        </p>
      ) : (
        <Panel role="alert" className="max-w-md bg-ink-850/90 p-6">
          <Eyebrow className="text-signal-300">LINE DOWN</Eyebrow>
          <p className="mt-2 text-sm leading-relaxed text-bone-200">{COPY.connectionError}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setLoad({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
            className="mt-4 tracking-[0.12em]"
          >
            TRY AGAIN
          </Button>
        </Panel>
      )}
    </main>
  );
}
