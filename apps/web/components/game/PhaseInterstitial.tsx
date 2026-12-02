'use client';

import { COPY } from '@dead-air/shared';
import { motion } from 'motion/react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect } from 'react';
import { useAudio } from '@/hooks/use-audio';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';

export type InterstitialKind = 'accusation' | 'expired' | 'closed';

const CONTENT: Record<InterstitialKind, { eyebrow: string; title: string; body: string; cta: string }> = {
  accusation: {
    eyebrow: 'The accusation',
    title: 'The questioning is over.',
    body: `Name the one who killed Silas Vane. ${COPY.accusationConfirmation}`,
    cta: 'Proceed to the accusation',
  },
  expired: {
    eyebrow: 'Case 001',
    title: COPY.incorrectOutcome,
    body: COPY.expired,
    cta: 'Open the case report',
  },
  closed: {
    eyebrow: 'Case 001',
    title: 'The file is sealed.',
    body: 'Your accusation stands. What happened in the listening room is ready to be told.',
    cta: 'Open the case report',
  },
};

/** Scene between the interrogation and the result route (accusation, expiry, a sealed case). */
export function PhaseInterstitial({
  kind,
  sessionId,
  onReturn,
}: {
  kind: InterstitialKind;
  sessionId: string;
  /** Present when the player opened the accusation early and may still go back to questioning. */
  onReturn?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const audio = useAudio();
  const content = CONTENT[kind];

  useEffect(() => {
    audio.playSfx('sfx-scene-transition');
  }, [audio, kind]);

  return (
    <main className="relative isolate flex min-h-dvh items-center bg-ink-950 px-4 text-bone-100 sm:px-10">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <Image
          src={kind === 'accusation' ? IMAGE_ASSETS.backgrounds.accusation : IMAGE_ASSETS.backgrounds.reveal}
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-ink-950/75" />
        <div className="landing-vignette absolute inset-0" />
      </div>
      <motion.section
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.75, ease: [0.22, 0.61, 0.36, 1] }}
        className="mx-auto w-full max-w-[640px]"
      >
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-brass-500">{content.eyebrow}</p>
        <h1 className="mt-3 font-display text-5xl font-medium leading-tight tracking-tight sm:text-6xl">
          {content.title}
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-bone-200">{content.body}</p>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link
            href={`/case/001/result/${encodeURIComponent(sessionId)}`}
            className="inline-flex min-h-12 items-center rounded-sm bg-brass-500 px-8 font-sans text-sm font-medium uppercase tracking-[0.12em] text-ink-950 transition-colors duration-[260ms] ease-out hover:bg-brass-300"
          >
            {content.cta}
          </Link>
          {onReturn ? (
            <button
              type="button"
              onClick={onReturn}
              className="inline-flex min-h-12 items-center px-4 font-mono text-xs uppercase tracking-[0.12em] text-bone-200 underline-offset-4 transition-colors duration-[220ms] ease-out hover:text-brass-300 hover:underline"
            >
              Return to questioning
            </button>
          ) : null}
        </div>
      </motion.section>
    </main>
  );
}
