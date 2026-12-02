'use client';

import { COPY, MAX_INPUT_CHARS, type ClueId } from '@dead-air/shared';
import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface AttachedClueChip {
  id: ClueId;
  title: string;
}

export interface MessageComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  attachedClues: AttachedClueChip[];
  onDetachClue: (id: ClueId) => void;
  /** Disables typing and sending (a response is pending, or the history is still opening). */
  disabled?: boolean;
  /** Voice status line (recording time, transcript, speaking, failures), shown above the input. */
  statusSlot?: ReactNode;
  /** Text / voice mode toggle, rendered beside the composer (Task 28). */
  modeSlot?: ReactNode;
  /** Microphone control, rendered beside the send button (Task 28). */
  voiceSlot?: ReactNode;
  className?: string;
}

/**
 * Question composer (PRD §7.4): grows to four lines, Enter sends, Shift+Enter adds a newline,
 * 1,200-character counter, attached evidence shown as removable chips.
 */
export function MessageComposer({
  value,
  onChange,
  onSubmit,
  attachedClues,
  onDetachClue,
  disabled = false,
  statusSlot,
  modeSlot,
  voiceSlot,
  className,
}: MessageComposerProps) {
  const counterId = useId();
  const canSend = !disabled && value.trim() !== '';

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canSend) onSubmit();
  };

  return (
    <form
      className={cn('border-t border-line bg-ink-900/95 px-4 pb-3 pt-3', className)}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSend) onSubmit();
      }}
    >
      {attachedClues.length > 0 ? (
        <ul aria-label="Evidence to present" className="mb-2 flex flex-wrap gap-2">
          {attachedClues.map((clue) => (
            <li
              key={clue.id}
              className="inline-flex items-center gap-1 rounded-sm border border-brass-500/50 bg-ink-850 pl-3 font-mono text-[11px] uppercase tracking-[0.12em] text-brass-300"
            >
              {clue.title}
              <button
                type="button"
                onClick={() => onDetachClue(clue.id)}
                aria-label={`Remove ${clue.title}`}
                className="inline-flex size-11 items-center justify-center text-bone-400 transition-colors duration-[220ms] ease-out hover:text-brass-300"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {statusSlot ? <div className="mb-2">{statusSlot}</div> : null}

      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor={`${counterId}-input`}>
          Your question
        </label>
        <textarea
          id={`${counterId}-input`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled}
          data-composer-input=""
          rows={1}
          maxLength={MAX_INPUT_CHARS}
          placeholder={COPY.composerPlaceholder}
          aria-describedby={counterId}
          className="field-sizing-content max-h-[7.5rem] min-h-11 flex-1 resize-none rounded-sm border border-line bg-ink-850 px-3 py-2.5 text-[15px] leading-6 text-bone-100 placeholder:text-bone-400/70 transition-colors duration-[220ms] ease-out focus:border-brass-500 focus:outline-none disabled:opacity-60"
        />
        {voiceSlot}
        <button
          type="submit"
          disabled={!canSend}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm bg-brass-500 px-4 font-mono text-xs uppercase tracking-[0.12em] text-ink-950 transition-colors duration-[260ms] ease-out hover:bg-brass-300 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Send
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="min-h-5">{modeSlot}</div>
        <p
          id={counterId}
          className={cn(
            'font-mono text-[11px] tracking-[0.08em]',
            value.length >= MAX_INPUT_CHARS ? 'text-signal-300' : 'text-bone-400',
          )}
        >
          {value.length} / {MAX_INPUT_CHARS}
        </p>
      </div>
    </form>
  );
}
