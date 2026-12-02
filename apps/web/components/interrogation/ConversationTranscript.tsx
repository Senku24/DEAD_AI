'use client';

import type { PublicCharacter } from '@dead-air/shared';
import { useEffect, useRef } from 'react';
import type { HistoryStatus, TranscriptMessage } from '@/lib/game-store';
import { cn } from '@/lib/cn';
import { DialogueMessage } from './DialogueMessage';
import { TypingIndicator } from './TypingIndicator';

export interface ConversationTranscriptProps {
  character: PublicCharacter;
  messages: TranscriptMessage[];
  /** Show the authored introduction (first selection only; never sent to the server). */
  showIntro: boolean;
  pending: boolean;
  history: HistoryStatus;
  onRetryHistory: () => void;
  reducedMotion: boolean;
  onRevealed: (messageId: string) => void;
  className?: string;
}

/** Only follow new lines when the reader is already near the bottom. */
const STICKY_PX = 96;

/** The selected suspect's conversation, newest at the bottom (PRD §7.4). */
export function ConversationTranscript({
  character,
  messages,
  showIntro,
  pending,
  history,
  onRetryHistory,
  reducedMotion,
  onRevealed,
  className,
}: ConversationTranscriptProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const stick = useRef(true);

  // Keep the newest line in view as replies arrive and reveal, unless the reader scrolled back.
  useEffect(() => {
    const el = scroller.current;
    const content = list.current;
    if (!el || !content) return;
    const follow = () => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    };
    follow();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(follow);
    observer.observe(content);
    return () => observer.disconnect();
  }, [character.id]);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending]);

  return (
    <div
      ref={scroller}
      onScroll={(event) => {
        const el = event.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_PX;
      }}
      className={cn('overflow-y-auto overscroll-contain', className)}
    >
      <ol
        ref={list}
        role="log"
        aria-live="polite"
        aria-label={`Conversation with ${character.name}`}
        className="mx-auto flex max-w-[760px] flex-col gap-5 px-4 py-6 sm:px-6"
      >
        {showIntro ? (
          <DialogueMessage
            message={{ id: `intro-${character.id}`, role: 'INTRO', content: character.introduction }}
            speaker={character.name}
            reducedMotion={reducedMotion}
          />
        ) : null}
        {messages.map((message) => (
          <DialogueMessage
            key={message.id}
            message={message}
            speaker={character.name}
            reducedMotion={reducedMotion}
            onRevealed={onRevealed}
          />
        ))}
        {history === 'loading' ? (
          <li role="status" className="font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
            Opening the interview notes…
          </li>
        ) : null}
        {history === 'error' ? (
          <li className="border-l border-signal-500/70 py-1 pl-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-bone-400">
              The earlier notes would not open.
            </p>
            <button
              type="button"
              onClick={onRetryHistory}
              className="mt-1 inline-flex min-h-11 items-center font-mono text-xs uppercase tracking-[0.12em] text-brass-300 underline-offset-4 hover:underline"
            >
              Try again
            </button>
          </li>
        ) : null}
        {pending ? (
          <li>
            <TypingIndicator name={character.name} />
          </li>
        ) : null}
      </ol>
    </div>
  );
}
