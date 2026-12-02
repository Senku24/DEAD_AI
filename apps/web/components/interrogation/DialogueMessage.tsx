'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { CLUE_IMAGE, IMAGE_ASSETS } from '@/lib/asset-manifest';
import type { TranscriptMessage } from '@/lib/game-store';
import { cn } from '@/lib/cn';
import { useGame } from '@/lib/game-store';

/** Progressive reveal rate for validated dialogue: ≈30 characters every 16ms. */
const CHARS_PER_STEP = 30;
const STEP_MS = 16;

export interface DialogueMessageProps {
  message: TranscriptMessage | { id: string; role: 'INTRO'; content: string };
  speaker: string;
  reducedMotion: boolean;
  /** Called once a fresh reply has been fully revealed. */
  onRevealed?: (id: string) => void;
}

/** One transcript line: the player's question, a suspect's reply, the authored intro, or a notice. */
export function DialogueMessage({ message, speaker, reducedMotion, onRevealed }: DialogueMessageProps) {
  const fresh = 'fresh' in message && message.fresh === true;
  const animate = fresh && !reducedMotion;
  const [shown, setShown] = useState(animate ? 0 : message.content.length);
  const length = message.content.length;

  useEffect(() => {
    if (!animate) return;
    const timer = setInterval(() => {
      setShown((n) => {
        const next = Math.min(length, n + CHARS_PER_STEP);
        if (next >= length) clearInterval(timer);
        return next;
      });
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [animate, length]);

  const done = !animate || shown >= length;
  useEffect(() => {
    if (fresh && done) onRevealed?.(message.id);
  }, [fresh, done, onRevealed, message.id]);

  if (message.role === 'SYSTEM') {
    return (
      <li className="border-l border-signal-500/70 py-1 pl-4">
        <p className="font-mono text-[11px] uppercase leading-relaxed tracking-[0.1em] text-bone-400">
          {message.content}
        </p>
        {message.quote ? (
          <p className="mt-1 text-sm italic leading-relaxed text-bone-400">“{message.quote}”</p>
        ) : null}
      </li>
    );
  }

  if (message.role === 'USER') {
    return (
      <li className="ml-auto max-w-[85%] text-right">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-storm-500">You</p>
        {message.presentedClueIds && message.presentedClueIds.length > 0 ? (
          <PresentedEvidence clueIds={message.presentedClueIds} />
        ) : null}
        <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-bone-200">{message.content}</p>
      </li>
    );
  }

  const intro = message.role === 'INTRO';
  return (
    <li className="max-w-[92%]">
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-brass-500">{speaker}</p>
      <p
        className={cn(
          'mt-1 whitespace-pre-wrap font-display text-xl leading-snug text-bone-100 sm:text-[22px]',
          intro && 'italic text-bone-200',
        )}
      >
        {animate ? (
          <>
            <span className="sr-only">{message.content}</span>
            <span aria-hidden="true">{message.content.slice(0, shown)}</span>
          </>
        ) : (
          message.content
        )}
      </p>
    </li>
  );
}

/** Evidence cards laid on the table with a question, shown above it in the transcript. */
function PresentedEvidence({ clueIds }: { clueIds: NonNullable<TranscriptMessage['presentedClueIds']> }) {
  const clues = useGame((s) => s.state?.clues);
  return (
    <ul aria-label="Evidence presented" className="mt-1.5 flex flex-wrap justify-end gap-2">
      {clueIds.map((id) => {
        const clue = clues?.find((c) => c.id === id);
        const image = clue?.image ?? CLUE_IMAGE[id] ?? IMAGE_ASSETS.textures.archivalPaper;
        return (
          <li
            key={id}
            className="flex max-w-[260px] items-center gap-2.5 rounded-sm border border-brass-500/50 bg-ink-850/90 p-1.5 pr-3 text-left"
          >
            <span className="relative size-11 shrink-0 overflow-hidden rounded-[2px] bg-ink-800">
              <Image src={image} alt="" fill sizes="44px" className="object-cover" />
            </span>
            <span className="min-w-0">
              <span className="block font-mono text-[9px] uppercase tracking-[0.14em] text-brass-500">
                Evidence presented
              </span>
              <span className="block truncate text-[13px] leading-snug text-bone-100">{clue?.title ?? 'Evidence'}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
