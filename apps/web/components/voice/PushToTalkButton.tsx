'use client';

import { COPY } from '@dead-air/shared';
import { useEffect, useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { VisuallyHidden } from '@/components/ui';
import type { RecorderStatus } from '@/hooks/use-recorder';
import { cn } from '@/lib/cn';
import { useGame } from '@/lib/game-store';
import { voiceInputBlock } from '@/lib/voice-availability';

/** A press held at least this long behaves as push-to-talk; a shorter one is tap-to-toggle. */
export const HOLD_THRESHOLD_MS = 400;

const LABEL: Record<RecorderStatus, string> = {
  idle: COPY.voiceIdle,
  requesting: 'REQUESTING MICROPHONE…',
  recording: COPY.voiceListening,
  processing: COPY.voiceProcessing,
  error: COPY.voiceIdle,
};

export interface PushToTalkButtonProps {
  status: RecorderStatus;
  /** Disables the control for reasons the caller owns (a reply is pending, history is loading). */
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
  className?: string;
}

/**
 * Microphone control. Press and hold to talk (release stops), or tap once to start and again to
 * stop; Space/Enter toggle from the keyboard. Availability comes from `state.voice`.
 */
export function PushToTalkButton({ status, disabled = false, onStart, onStop, className }: PushToTalkButtonProps) {
  const voice = useGame((s) => s.state?.voice);
  const block = voiceInputBlock(voice);
  const hintId = useId();
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  const downAt = useRef<number | null>(null);
  const stoppedByDown = useRef(false);

  const recording = status === 'recording';
  const busy = status === 'processing';
  const inert = disabled || block !== null || busy;
  const hint =
    block === 'turns_exhausted' ? 'No voice turns left. Continue in text.' : block ? COPY.voiceFallback : null;

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (inert || event.button !== 0) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // capture is best effort (synthetic or already-released pointers)
    }
    if (statusRef.current === 'recording') {
      stoppedByDown.current = true;
      downAt.current = null;
      onStop();
      return;
    }
    stoppedByDown.current = false;
    downAt.current = Date.now();
    onStart();
  };

  const release = () => {
    const pressedAt = downAt.current;
    downAt.current = null;
    if (stoppedByDown.current || pressedAt === null) return;
    if (Date.now() - pressedAt >= HOLD_THRESHOLD_MS && statusRef.current === 'recording') onStop();
  };

  const toggle = () => {
    if (inert) return;
    if (statusRef.current === 'recording') onStop();
    else if (statusRef.current !== 'requesting') onStart();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) toggle();
  };

  const label = LABEL[status];

  return (
    <>
      <button
        type="button"
        aria-pressed={recording}
        aria-label={label}
        aria-describedby={hint ? hintId : undefined}
        disabled={inert}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => {
          if (event.key === ' ') event.preventDefault();
        }}
        onClick={(event) => event.preventDefault()}
        className={cn(
          'relative inline-flex size-11 shrink-0 touch-none select-none items-center justify-center rounded-full border transition-colors duration-[220ms] ease-out disabled:cursor-not-allowed disabled:opacity-40',
          recording
            ? 'border-signal-500 bg-signal-500/20 text-signal-300'
            : 'border-line bg-ink-850 text-bone-100 hover:border-brass-500 hover:text-brass-300',
          className,
        )}
      >
        {recording ? (
          <span aria-hidden="true" className="absolute inset-0 rounded-full border border-signal-500 motion-safe:animate-ping" />
        ) : null}
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
      <VisuallyHidden role="status" aria-live="polite">
        {status === 'idle' || status === 'error' ? '' : label}
      </VisuallyHidden>
      {hint ? <VisuallyHidden id={hintId}>{hint}</VisuallyHidden> : null}
    </>
  );
}
