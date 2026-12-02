'use client';

import { COPY, type GamePhase } from '@dead-air/shared';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '@/components/brand/BrandMark';
import { CaseCover } from '@/components/brand/CaseCover';
import { HowToPlayDialog } from '@/components/overlays/HowToPlayDialog';
import { SettingsDialog } from '@/components/overlays/SettingsDialog';
import { Button, Eyebrow, Panel } from '@/components/ui';
import { useAudio } from '@/hooks/use-audio';
import { api, ApiClientError, type CurrentSession } from '@/lib/api-client';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { useGame } from '@/lib/game-store';

type Status = 'idle' | 'creating' | 'rate-limited' | 'unavailable';

const RATE_LIMITED_MESSAGE =
  'Too many cases have been opened from this line tonight. The house will receive you again within the hour.';

/** Where an existing session picks up, by phase. */
export function resumePath({ sessionId, phase }: CurrentSession): string {
  const id = encodeURIComponent(sessionId);
  const finished: GamePhase[] = ['REVEAL', 'EXPIRED', 'COMPLETED'];
  if (phase === 'BRIEFING') return '/case/001/briefing';
  if (finished.includes(phase)) return `/case/001/result/${id}`;
  return `/case/001/play/${id}`;
}

/** Screen 01 (PRD §7.2): Vesper House at night, the case title, and the way in. */
export function LandingScene() {
  const router = useRouter();
  const { unlock, startAmbience } = useAudio();
  const [status, setStatus] = useState<Status>('idle');
  const [resume, setResume] = useState<CurrentSession | null>(null);
  const [dialog, setDialog] = useState<'how' | 'settings' | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api
      .currentSession()
      .then((session) => {
        if (!cancelled) setResume(session);
      })
      .catch(() => {
        // No resumable case (404) or the API is unreachable: the landing simply offers a new case.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const enterCase = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setStatus('creating');
    // Audio may only start inside this click gesture; the storm begins once the context is running.
    void unlock();
    startAmbience('ambience-storm-loop');
    try {
      await api.createSession('TEXT');
      useGame.getState().reset();
      router.push('/case/001/briefing');
      // Stay "creating" (and locked) while the briefing route loads.
    } catch (err) {
      submitting.current = false;
      setStatus(err instanceof ApiClientError && err.code === 'RATE_LIMITED' ? 'rate-limited' : 'unavailable');
    }
  };

  const resumeCase = () => {
    if (!resume) return;
    void unlock();
    router.push(resumePath(resume));
  };

  const creating = status === 'creating';

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-ink-950 text-bone-100">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="landing-drift absolute inset-0">
          <Image
            src={IMAGE_ASSETS.backgrounds.landing}
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-[70%_center]"
          />
        </div>
        <div className="landing-flicker absolute inset-0" />
        <div className="landing-rain absolute inset-0" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950/95 via-ink-950/60 to-ink-950/10" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/50 via-transparent to-ink-950/90" />
        <div className="landing-vignette absolute inset-0" />
      </div>

      <div className="relative mx-auto flex min-h-dvh max-w-[1440px] flex-col px-4 py-5 sm:px-10 sm:py-8">
        <header className="flex items-center gap-3">
          <BrandMark size={28} />
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-bone-200">
            DEAD AIR <span className="text-storm-500">/</span> {COPY.landingEyebrow}
          </p>
        </header>

        <section className="flex flex-1 flex-col justify-center py-12">
          <div className="max-w-2xl">
            <h1 className="font-display text-7xl font-medium leading-[0.9] tracking-[-0.02em] text-bone-100 sm:text-8xl md:text-9xl">
              DEAD AIR
            </h1>
            <p className="mt-5 font-display text-2xl italic text-bone-200 sm:text-3xl">
              Every voice leaves a trace.
            </p>
            <CaseCover className="mt-8" />

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Button
                onClick={enterCase}
                aria-busy={creating}
                aria-disabled={creating}
                className="min-h-12 px-8 tracking-[0.12em]"
              >
                {COPY.landingCta}
              </Button>
              {resume ? (
                <Button variant="secondary" onClick={resumeCase} className="min-h-12 px-6 tracking-[0.12em]">
                  RESUME CASE
                </Button>
              ) : null}
              <Button
                variant="ghost"
                onClick={() => setDialog('how')}
                className="min-h-12 px-3 font-mono text-xs tracking-[0.12em] underline-offset-4 hover:underline"
              >
                HOW TO PLAY
              </Button>
            </div>

            <div aria-live="polite" className="mt-6 max-w-md">
              {creating ? (
                <p role="status" className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
                  Opening the case file…
                </p>
              ) : null}
              {status === 'rate-limited' ? (
                <p role="alert" className="border-l border-signal-500 pl-4 text-sm leading-relaxed text-bone-200">
                  {RATE_LIMITED_MESSAGE}
                </p>
              ) : null}
              {status === 'unavailable' ? (
                <Panel role="alert" className="bg-ink-850/90 p-5">
                  <Eyebrow className="text-signal-300">LINE DOWN</Eyebrow>
                  <p className="mt-2 text-sm leading-relaxed text-bone-200">{COPY.connectionError}</p>
                  <Button variant="secondary" onClick={enterCase} className="mt-4 tracking-[0.12em]">
                    TRY AGAIN
                  </Button>
                </Panel>
              ) : null}
            </div>
          </div>
        </section>

        <footer className="flex items-center justify-between gap-4">
          <button
            type="button"
            aria-label="Settings"
            onClick={() => setDialog('settings')}
            className="inline-flex size-11 items-center justify-center rounded-sm border border-line text-bone-200 transition-colors duration-[220ms] ease-out hover:border-brass-500 hover:text-brass-300"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
              <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="10" cy="17" r="2" />
            </svg>
          </button>
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-bone-400">
            A FICTIONAL DETECTIVE EXPERIENCE
          </p>
        </footer>
      </div>

      <HowToPlayDialog open={dialog === 'how'} onClose={() => setDialog(null)} />
      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} />
    </main>
  );
}
