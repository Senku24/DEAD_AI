'use client';

import { COPY } from '@dead-air/shared';
import { useEffect, useRef } from 'react';
import { useAudio } from '@/hooks/use-audio';
import { useServerClock } from '@/hooks/use-server-clock';
import { cn } from '@/lib/cn';
import { useGame } from '@/lib/game-store';
import { useSettings } from '@/lib/settings-store';

/** The red shift starts here (PRD §2.6 / §7.4). */
const WARN_FROM = 60;
/** One warning tick per second from here down. */
const TICK_FROM = 20;

/** If no phase change has arrived this long after zero, re-read the state ourselves. */
const ZERO_REFRESH_MS = 1500;

const pad = (n: number) => String(n).padStart(2, '0');

export function formatClock(seconds: number): string {
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`;
}

/** Server-synced `MM:SS` countdown for the current phase. */
export function GameTimer({ className }: { className?: string }) {
  const seconds = useServerClock();
  const audio = useAudio();
  const audible = useSettings((s) => s.effects > 0 && s.master > 0);
  const lastTick = useRef<number | null>(null);

  useEffect(() => {
    if (seconds === null || seconds <= 0 || seconds > TICK_FROM || !audible) return;
    if (lastTick.current === seconds) return;
    lastTick.current = seconds;
    audio.playSfx('sfx-warning-tick');
  }, [seconds, audible, audio]);

  // The server announces phase changes over SSE; this covers a stream that is down at the boundary.
  useEffect(() => {
    if (seconds !== 0) return;
    const timer = setTimeout(() => void useGame.getState().refreshState(), ZERO_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [seconds]);

  const heat = seconds === null || seconds > WARN_FROM ? 0 : (WARN_FROM - seconds) / WARN_FROM;
  const final = seconds !== null && seconds <= TICK_FROM;
  const label =
    seconds === null
      ? COPY.timerLabel
      : `${COPY.timerLabel} ${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`;

  return (
    <div role="timer" aria-label={label} className={cn('flex items-baseline gap-3', className)}>
      <span aria-hidden="true" className="hidden font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400 sm:inline">
        {COPY.timerLabel}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'font-mono text-xl tabular-nums tracking-[0.06em] transition-colors duration-[900ms] ease-out sm:text-2xl',
          final && 'underline decoration-signal-500/70 decoration-1 underline-offset-[6px]',
        )}
        style={{
          color: `color-mix(in srgb, var(--signal-300) ${Math.round(heat * 100)}%, var(--bone-100))`,
        }}
      >
        {seconds === null ? '--:--' : formatClock(seconds)}
      </span>
    </div>
  );
}
