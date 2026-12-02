'use client';

import { COPY, type AccusationResponse, type CharacterId } from '@dead-air/shared';
import { motion } from 'motion/react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, Eyebrow } from '@/components/ui';
import { useAudio } from '@/hooks/use-audio';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { api } from '@/lib/api-client';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { cn } from '@/lib/cn';
import { useGame } from '@/lib/game-store';
import { useSettings } from '@/lib/settings-store';

/** Time between reveal sections, and how long the expiry line stands alone first. */
const SECTION_MS = 4200;
const EXPIRED_MS = 3200;

type Fetch = { kind: 'loading' } | { kind: 'ready'; response: AccusationResponse } | { kind: 'error' };

export interface RevealSceneProps {
  sessionId: string;
  /** The accusation response, when the player just made it. Otherwise it is fetched via `api.reveal`. */
  initial?: AccusationResponse;
  /** Time ran out: the expiry line comes first. */
  expired?: boolean;
}

/** Screen 07 (PRD §7.8): the murderer's portrait, the authored reveal in timed sections, the outcome. */
export function RevealScene({ sessionId, initial, expired = false }: RevealSceneProps) {
  const reducedMotion = useReducedMotion();
  const audio = useAudio();
  const router = useRouter();
  const characters = useGame((s) => s.state?.characters);
  const narration = useSettings((s) => s.narration);
  const narratorAvailable = useGame((s) => s.state?.voice.narratorAvailable ?? false);

  const [fetchedState, setFetched] = useState<Fetch>({ kind: 'loading' });
  // `initial` can arrive after mount (the REVEAL phase event may beat the accuse response), so it
  // always wins over the fetch state rather than only seeding it.
  const fetched: Fetch = initial ? { kind: 'ready', response: initial } : fetchedState;
  const [attempt, setAttempt] = useState(0);
  const [introDone, setIntroDone] = useState(!expired);
  const [shown, setShown] = useState(1);
  const [restarting, setRestarting] = useState(false);
  const [restartFailed, setRestartFailed] = useState(false);
  const restartRef = useRef(false);
  const sfxPlayed = useRef(false);

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    void api
      .reveal(sessionId)
      .then((response) => {
        if (!cancelled) setFetched({ kind: 'ready', response });
      })
      .catch(() => {
        if (!cancelled) setFetched({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, initial, attempt]);

  const response = fetched.kind === 'ready' ? fetched.response : null;
  const total = response?.reveal.sections.length ?? 0;
  const visible = !introDone ? 0 : reducedMotion ? total : Math.min(shown, total);
  const finished = response !== null && introDone && visible >= total;

  // The expiry line stands alone for a beat (instantly under reduced motion).
  useEffect(() => {
    if (introDone) return;
    const timer = setTimeout(() => setIntroDone(true), reducedMotion ? 0 : EXPIRED_MS);
    return () => clearTimeout(timer);
  }, [introDone, reducedMotion]);

  useEffect(() => {
    if (!response || !introDone || reducedMotion || shown >= total) return;
    const timer = setTimeout(() => setShown((n) => n + 1), SECTION_MS);
    return () => clearTimeout(timer);
  }, [response, introDone, reducedMotion, shown, total]);

  useEffect(() => {
    if (!finished || !response || sfxPlayed.current) return;
    sfxPlayed.current = true;
    audio.playSfx(response.result === 'CASE_CLOSED' ? 'sfx-case-closed' : 'sfx-case-unsolved');
  }, [finished, response, audio]);

  // Optional narrator voice; any failure leaves the scene silent.
  const wantNarration = response !== null && narration === 'listen' && narratorAvailable;
  useEffect(() => {
    if (!wantNarration) return;
    const abort = new AbortController();
    let stop: (() => void) | null = null;
    void api
      .narration(sessionId, 'reveal', abort.signal)
      .then((res) => {
        if (abort.signal.aborted) return;
        stop = audio.playStream(res).stop;
      })
      .catch(() => undefined);
    return () => {
      abort.abort();
      stop?.();
    };
  }, [wantNarration, sessionId, audio]);

  const playAgain = async () => {
    if (restartRef.current) return;
    restartRef.current = true;
    setRestarting(true);
    setRestartFailed(false);
    try {
      await api.createSession('TEXT');
      router.push('/case/001/briefing');
    } catch {
      restartRef.current = false;
      setRestarting(false);
      setRestartFailed(true);
    }
  };

  const killerId: CharacterId | null = response?.report.killerId ?? null;
  const murderer = characters?.find((c) => c.id === killerId);
  const closed = response?.result === 'CASE_CLOSED';

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-ink-950 px-4 py-10 text-bone-100 sm:px-10">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <Image src={IMAGE_ASSETS.backgrounds.reveal} alt="" fill sizes="100vw" className="object-cover opacity-40" />
        <div className="absolute inset-0 bg-ink-950/85" />
        <div className="landing-vignette absolute inset-0" />
      </div>

      {!introDone ? (
        <div className="mx-auto flex min-h-[70dvh] max-w-[640px] flex-col justify-center">
          <Eyebrow className="text-brass-500">Case 001</Eyebrow>
          <p role="status" className="mt-3 font-display text-4xl leading-snug sm:text-5xl">
            {COPY.expired}
          </p>
          <Button variant="ghost" onClick={() => setIntroDone(true)} className="mt-8 self-start px-3 font-mono text-xs uppercase tracking-[0.12em]">
            Skip
          </Button>
        </div>
      ) : fetched.kind === 'loading' ? (
        <p role="status" className="mt-[40dvh] text-center font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
          Opening the sealed file…
        </p>
      ) : fetched.kind === 'error' || !response ? (
        <div role="alert" className="mx-auto mt-[30dvh] max-w-md text-center">
          <p className="text-sm leading-relaxed text-bone-200">{COPY.connectionError}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setFetched({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
            className="mt-4 tracking-[0.12em]"
          >
            TRY AGAIN
          </Button>
        </div>
      ) : (
        <div className="mx-auto grid max-w-[1100px] gap-8 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] md:items-center md:gap-12">
          <motion.figure
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reducedMotion ? 0 : 0.9 }}
            className="mx-auto w-full max-w-[260px] md:max-w-none"
          >
            <div
              className={cn(
                'relative aspect-[3/4] overflow-hidden rounded-sm border-2 bg-ink-800 shadow-2xl shadow-ink-950',
                finished ? (closed ? 'border-brass-500' : 'border-storm-500') : 'border-line',
              )}
            >
              <Image
                src={IMAGE_ASSETS.characters[response.report.killerId]}
                alt={murderer ? `Portrait of ${murderer.name}, the killer` : 'Portrait of the killer'}
                fill
                sizes="(min-width: 768px) 320px, 260px"
                className="object-cover"
              />
            </div>
            <figcaption className="mt-3 font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
              The killer{murderer ? `: ${murderer.name}` : ''}
            </figcaption>
          </motion.figure>

          <section aria-label="The reveal">
            <Eyebrow className="text-brass-500">What happened</Eyebrow>
            <div className="mt-4 space-y-5" aria-live="polite">
              {response.reveal.sections.slice(0, visible).map((text, index) => (
                <motion.p
                  key={index}
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.8, ease: 'easeOut' }}
                  className="font-display text-xl leading-snug text-bone-100 sm:text-2xl"
                >
                  {text}
                </motion.p>
              ))}
            </div>

            {finished ? (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reducedMotion ? 0 : 0.7 }}
                className="mt-10"
              >
                <motion.div
                  aria-hidden="true"
                  initial={reducedMotion ? false : { backgroundColor: 'var(--signal-500)' }}
                  animate={{ backgroundColor: closed ? 'var(--brass-500)' : 'var(--storm-500)' }}
                  transition={{ duration: reducedMotion ? 0 : 1.6 }}
                  className="mb-4 h-0.5 w-24"
                />
                <h1
                  className={cn(
                    'font-display text-5xl font-medium tracking-tight sm:text-6xl',
                    closed ? 'text-brass-300' : 'text-bone-200',
                  )}
                >
                  {closed ? COPY.correctOutcome : COPY.incorrectOutcome}
                </h1>
                <p className="mt-2 font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
                  {expired && response.selectedSuspectId === null
                    ? 'No accusation was made'
                    : closed
                      ? 'You named the killer'
                      : 'The killer was never named'}
                </p>
                {response.report.recap.length > 0 ? (
                  <ul className="mt-5 max-w-prose list-disc space-y-1 pl-5 text-sm leading-relaxed text-bone-200">
                    {response.report.recap.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    href={`/case/001/result/${encodeURIComponent(sessionId)}`}
                    className="inline-flex min-h-12 items-center rounded-sm bg-brass-500 px-8 font-sans text-sm font-medium uppercase tracking-[0.12em] text-ink-950 transition-colors duration-[260ms] ease-out hover:bg-brass-300"
                  >
                    VIEW CASE REPORT
                  </Link>
                  <Button
                    variant="secondary"
                    onClick={playAgain}
                    aria-busy={restarting}
                    aria-disabled={restarting}
                    className="min-h-12 px-8 tracking-[0.12em]"
                  >
                    PLAY AGAIN
                  </Button>
                </div>
                {restartFailed ? (
                  <p role="alert" className="mt-3 text-sm text-signal-300">
                    {COPY.connectionError}
                  </p>
                ) : null}
              </motion.div>
            ) : (
              <Button
                variant="ghost"
                onClick={() => setShown(total)}
                className="mt-8 px-3 font-mono text-xs uppercase tracking-[0.12em] underline-offset-4 hover:underline"
              >
                Skip
              </Button>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
