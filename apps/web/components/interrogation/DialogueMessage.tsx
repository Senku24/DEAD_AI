'use client';

import { useEffect, useState } from 'react';
import type { TranscriptMessage } from '@/lib/game-store';
import { cn } from '@/lib/cn';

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
