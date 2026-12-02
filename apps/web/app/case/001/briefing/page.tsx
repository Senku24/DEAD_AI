'use client';

import { COPY, OPENING_NARRATION } from '@dead-air/shared';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BriefingTimeline } from '@/components/cinematic/BriefingTimeline';
import { CinematicTextReveal } from '@/components/cinematic/CinematicTextReveal';
import { NarrationToggle, type NarrationMode } from '@/components/voice/NarrationToggle';
import { Button, Eyebrow, MusicToggle, Panel } from '@/components/ui';
import { useAudio } from '@/hooks/use-audio';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { api, ApiClientError } from '@/lib/api-client';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { useGame } from '@/lib/game-store';
import { useSettings } from '@/lib/settings-store';

/** Delay between paragraphs while the opening is read (PRD §7.3). */
const PARAGRAPH_MS = 2600;
const FINISHED = ['REVEAL', 'EXPIRED', 'COMPLETED'];

type Load = { kind: 'loading' } | { kind: 'ready'; sessionId: string } | { kind: 'error' };

const noSession = (err: unknown) =>
  err instanceof ApiClientError &&
  (err.code === 'SESSION_NOT_FOUND' || err.status === 404 || err.status === 401);

/** Screen 02 (PRD §7.3): the opening story, then BEGIN INVESTIGATION starts the clock. */
export default function BriefingPage() {
  const router = useRouter();
  const audio = useAudio();
  const audioRef = useRef(audio);
  const routerRef = useRef(router);
  useEffect(() => {
    audioRef.current = audio;
    routerRef.current = router;
  });
  const reducedMotion = useReducedMotion();
  const preferred = useSettings((s) => s.narration);

  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<NarrationMode>('read');
  const [voiceNotice, setVoiceNotice] = useState(false);
  const [visible, setVisible] = useState(1);
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  const total = OPENING_NARRATION.length;
  const allShown = reducedMotion || visible >= total;
  const shown = reducedMotion ? total : visible;

  const narratorAvailable = useRef(false);
  const startingRef = useRef(false);
  const narrationRef = useRef<{ stop: () => void; abort: AbortController } | null>(null);
  const requestId = useRef(0);

  const stopNarration = useCallback(() => {
    requestId.current += 1;
    narrationRef.current?.abort.abort();
    narrationRef.current?.stop();
    narrationRef.current = null;
  }, []);

  // Resolve the session: no cookie -> landing; past the briefing -> where it belongs.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const current = await api.currentSession();
        if (cancelled) return;
        const id = encodeURIComponent(current.sessionId);
        if (current.phase !== 'BRIEFING') {
          routerRef.current.replace(
            FINISHED.includes(current.phase) ? `/case/001/result/${id}` : `/case/001/play/${id}`,
          );
          return;
        }
        const state = await api.state(current.sessionId);
        if (cancelled) return;
        useGame.getState().setState(state);
        narratorAvailable.current = state.voice.narratorAvailable;
        setLoad({ kind: 'ready', sessionId: current.sessionId });
      } catch (err) {
        if (cancelled) return;
        if (noSession(err)) routerRef.current.replace('/');
        else setLoad({ kind: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const sessionId = load.kind === 'ready' ? load.sessionId : null;

  const listen = useCallback(
    async (id: string) => {
      stopNarration();
      const mine = requestId.current;
      if (!narratorAvailable.current) {
        setMode('read');
        setVoiceNotice(true);
        return;
      }
      setMode('listen');
      setVoiceNotice(false);
      const abort = new AbortController();
      narrationRef.current = { stop: () => undefined, abort };
      try {
        const response = await api.narration(id, 'opening', abort.signal);
        if (mine !== requestId.current) return;
        const handle = audioRef.current.playStream(response);
        narrationRef.current = { stop: handle.stop, abort };
      } catch {
        if (mine !== requestId.current) return;
        narrationRef.current = null;
        setMode('read');
        setVoiceNotice(true);
      }
    },
    [stopNarration],
  );

  const changeMode = (next: NarrationMode) => {
    if (!sessionId || next === mode) return;
    if (next === 'read') {
      stopNarration();
      setMode('read');
      setVoiceNotice(false);
      return;
    }
    void audioRef.current.unlock();
    void listen(sessionId);
  };

  // Honour the saved READ/LISTEN preference once, when the case file is ready.
  const preferenceApplied = useRef(false);
  useEffect(() => {
    if (!sessionId || preferenceApplied.current) return;
    preferenceApplied.current = true;
    if (preferred === 'listen') void listen(sessionId);
  }, [sessionId, preferred, listen]);

  // Timed paragraph reveal; Continue / Skip change `visible`, which restarts the timer.
  useEffect(() => {
    if (!sessionId || allShown) return;
    const timer = setTimeout(() => setVisible((v) => Math.min(v + 1, total)), PARAGRAPH_MS);
    return () => clearTimeout(timer);
  }, [sessionId, allShown, visible, total]);

  useEffect(() => stopNarration, [stopNarration]);

  const begin = async () => {
    if (!sessionId || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setStartFailed(false);
    void audioRef.current.unlock();
    try {
      await api.start(sessionId);
      stopNarration();
      audioRef.current.playSfx('sfx-scene-transition');
      router.push(`/case/001/play/${encodeURIComponent(sessionId)}`);
      // Stay locked while the play route loads.
    } catch {
      startingRef.current = false;
      setStarting(false);
      setStartFailed(true);
    }
  };

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-ink-950 text-bone-100">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <Image
          src={IMAGE_ASSETS.backgrounds.grandHall}
          alt=""
          fill
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-ink-950/70" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/60 via-ink-950/30 to-ink-950/90" />
        <div className="landing-vignette absolute inset-0" />
      </div>

      <div className="relative mx-auto flex min-h-dvh max-w-[1440px] flex-col px-4 py-5 sm:px-10 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Eyebrow className="text-bone-200">
            DEAD AIR <span className="text-storm-500">/</span> BRIEFING
          </Eyebrow>
          <div className="flex items-center gap-2">
            {load.kind === 'ready' ? (
              <NarrationToggle mode={mode} onChange={changeMode} disabled={starting} />
            ) : null}
            <MusicToggle />
          </div>
        </header>

        {load.kind === 'error' ? (
          <section className="flex flex-1 items-center justify-center py-12">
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
          </section>
        ) : null}

        {load.kind === 'loading' ? (
          <section className="flex flex-1 items-center justify-center py-12">
            <p role="status" className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
              Opening the case file…
            </p>
          </section>
        ) : null}

        {load.kind === 'ready' ? (
          <div className="flex flex-1 items-center gap-16 py-10 desk:justify-between">
            <section className="mx-auto w-full max-w-[720px] desk:mx-0">
              <CinematicTextReveal
                paragraphs={OPENING_NARRATION}
                visible={shown}
                reducedMotion={reducedMotion}
              />

              {voiceNotice ? (
                <p role="status" className="mt-6 border-l border-brass-500 pl-4 text-sm text-bone-200">
                  {COPY.voiceFallback}
                </p>
              ) : null}

              <div className="mt-10 flex flex-wrap items-center gap-3">
                {!allShown ? (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => setVisible((v) => Math.min(v + 1, total))}
                      className="px-6 tracking-[0.12em]"
                    >
                      Continue
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setVisible(total)}
                      className="px-3 font-mono text-xs tracking-[0.12em] underline-offset-4 hover:underline"
                    >
                      Skip narration
                    </Button>
                  </>
                ) : null}
                <Button
                  onClick={begin}
                  aria-busy={starting}
                  aria-disabled={starting}
                  className="min-h-12 px-8 tracking-[0.12em]"
                >
                  {COPY.briefingCta}
                </Button>
              </div>

              <div aria-live="polite" className="mt-6 max-w-md">
                {starting ? (
                  <p role="status" className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
                    Opening the listening room…
                  </p>
                ) : null}
                {startFailed ? (
                  <p role="alert" className="border-l border-signal-500 pl-4 text-sm leading-relaxed text-bone-200">
                    {COPY.connectionError}
                  </p>
                ) : null}
              </div>
            </section>

            <BriefingTimeline />
          </div>
        ) : null}
      </div>
    </main>
  );
}
