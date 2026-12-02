'use client';

import {
  COPY,
  type CaseReport as CaseReportData,
  type CharacterId,
  type ConversationMessage,
  type PublicCharacter,
} from '@dead-air/shared';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CaseReport } from '@/components/game/CaseReport';
import { Button, Eyebrow, Panel } from '@/components/ui';
import { api, ApiClientError } from '@/lib/api-client';

type Load =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      report: CaseReportData;
      characters: PublicCharacter[] | null;
      transcripts: Record<CharacterId, ConversationMessage[]> | null;
    }
  | { kind: 'error' };

const noSession = (err: unknown) =>
  err instanceof ApiClientError &&
  (err.code === 'SESSION_NOT_FOUND' || err.status === 404 || err.status === 401);

/** Screen 08 (PRD §7.9): verifies the session, completes it (idempotent) and shows the case report. */
export default function ResultPage() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = params.sessionId;
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });

  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<'reopen' | 'delete' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const busyRef = useRef(false);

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
        const report = await api.complete(sessionId);
        const [characters, transcripts] = await Promise.all([
          api.state(sessionId).then((s) => s.characters, () => null),
          api.transcripts(sessionId).catch(() => null),
        ]);
        if (cancelled) return;
        setLoad({ kind: 'ready', report, characters, transcripts });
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

  const run = async (kind: 'reopen' | 'delete', action: () => Promise<void>, to: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setActionError(null);
    try {
      await action();
      routerRef.current.push(to);
    } catch {
      busyRef.current = false;
      setBusy(null);
      setActionError(COPY.connectionError);
    }
  };

  if (load.kind === 'ready') {
    return (
      <CaseReport
        report={load.report}
        characters={load.characters}
        transcripts={load.transcripts}
        busy={busy}
        error={actionError}
        onReopen={() => void run('reopen', async () => void (await api.createSession('TEXT')), '/case/001/briefing')}
        onDelete={() => void run('delete', () => api.deleteSession(sessionId), '/')}
      />
    );
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-950 px-4 text-bone-100">
      {load.kind === 'loading' ? (
        <p role="status" className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
          Opening the case file…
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
