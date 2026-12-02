'use client';

import { useEffect, useState } from 'react';
import { remaining } from '@/lib/clock';
import { useGame } from '@/lib/game-store';

const TICK_MS = 250;

/**
 * Whole seconds left in the current phase, measured on the server clock (the store keeps the
 * client→server offset fresh from `serverNow`). Re-evaluated every 250ms; null when no clock runs.
 */
export function useServerClock(): number | null {
  const target = useGame((s) => s.state?.phaseEndsAt ?? s.state?.deadlineAt ?? null);
  const offset = useGame((s) => s.clockOffset);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!target) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [target]);

  return target ? remaining(target, offset, now) : null;
}
