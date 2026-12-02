'use client';

import { COPY, type AccusationResponse, type CharacterId, type PublicCharacter } from '@dead-air/shared';
import { motion } from 'motion/react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { Button, Eyebrow, Panel } from '@/components/ui';
import { useAudio } from '@/hooks/use-audio';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { api, ApiClientError } from '@/lib/api-client';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { AccusationCard } from './AccusationCard';

export interface AccusationSceneProps {
  sessionId: string;
  characters: PublicCharacter[];
  onRevealed: (response: AccusationResponse) => void;
  /** Present while questioning is still open: the player may step back. */
  onReturn?: () => void;
}

/** Screen 06 (PRD §7.7): five cards, no preselection; choose one, confirm once. */
export function AccusationScene({ sessionId, characters, onRevealed, onReturn }: AccusationSceneProps) {
  const reducedMotion = useReducedMotion();
  const audio = useAudio();
  const [selectedId, setSelectedId] = useState<CharacterId | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const selected = characters.find((c) => c.id === selectedId) ?? null;

  useEffect(() => {
    audio.playSfx('sfx-scene-transition');
  }, [audio]);

  const confirm = async () => {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      onRevealed(await api.accuse(sessionId, selected.id));
    } catch (err) {
      // The case already closed (time ran out or a prior accusation landed): show what the server holds.
      if (err instanceof ApiClientError && (err.code === 'SESSION_EXPIRED' || err.code === 'INVALID_PHASE')) {
        try {
          onRevealed(await api.reveal(sessionId));
          return;
        } catch {
          // fall through to the generic message
        }
      }
      inFlight.current = false;
      setSubmitting(false);
      setError(COPY.connectionError);
    }
  };

  return (
    <main className="relative isolate min-h-dvh bg-ink-950 px-4 py-8 text-bone-100 sm:px-10">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <Image src={IMAGE_ASSETS.backgrounds.accusation} alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-ink-950/80" />
        <div className="landing-vignette absolute inset-0" />
      </div>
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.75, ease: [0.22, 0.61, 0.36, 1] }}
        className="mx-auto w-full max-w-[1200px]"
      >
        <Eyebrow className="text-brass-500">The accusation</Eyebrow>
        <h1 className="mt-3 font-display text-4xl font-medium leading-tight tracking-tight sm:text-6xl">
          WHO KILLED SILAS VANE?
        </h1>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 desk:grid-cols-5">
          {characters.map((character) => (
            <AccusationCard
              key={character.id}
              character={character}
              selected={character.id === selectedId}
              disabled={submitting}
              onSelect={() => setSelectedId(character.id)}
            />
          ))}
        </div>

        <div className="mt-8 min-h-28" aria-live="polite">
          {selected ? (
            <Panel className="flex flex-col gap-4 bg-ink-900/90 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Eyebrow className="text-brass-300">Your accusation: {selected.name}</Eyebrow>
                <p className="mt-1 font-display text-2xl text-bone-100">{COPY.accusationFinal}</p>
              </div>
              <Button
                onClick={confirm}
                aria-busy={submitting}
                aria-disabled={submitting}
                className="min-h-12 px-8 tracking-[0.12em]"
              >
                CONFIRM ACCUSATION
              </Button>
            </Panel>
          ) : null}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-signal-300">
              {error}
            </p>
          ) : null}
        </div>

        {onReturn ? (
          <Button
            variant="ghost"
            onClick={onReturn}
            disabled={submitting}
            className="mt-2 px-3 font-mono text-xs uppercase tracking-[0.12em] underline-offset-4 hover:underline"
          >
            Return to questioning
          </Button>
        ) : null}
      </motion.div>
    </main>
  );
}
