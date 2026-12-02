'use client';

import { useEffect, useRef } from 'react';
import { useServerClock } from '@/hooks/use-server-clock';
import { useGame } from '@/lib/game-store';

const WARNINGS = [
  { at: 60, message: 'One minute left on the clock.' },
  { at: 20, message: 'Twenty seconds. Make them count.' },
] as const;

/** Toasts at 60s and 20s remaining in the phase (PRD §7.10). Renders nothing itself. */
export function TimeWarning() {
  const seconds = useServerClock();
  const phase = useGame((s) => s.state?.phase);
  const fired = useRef(new Set<number>());

  // A new phase gets its own clock, so its warnings are fresh.
  useEffect(() => {
    fired.current.clear();
  }, [phase]);

  useEffect(() => {
    if (seconds === null || seconds <= 0) return;
    // Most urgent threshold first: a late reload at 15s gets the 20s notice, never the 60s one.
    const due = [...WARNINGS].reverse().find((w) => seconds <= w.at);
    if (!due || fired.current.has(due.at)) return;
    for (const w of WARNINGS) if (w.at >= due.at) fired.current.add(w.at);
    useGame.getState().pushToast({ kind: 'info', message: due.message });
  }, [seconds]);

  return null;
}
