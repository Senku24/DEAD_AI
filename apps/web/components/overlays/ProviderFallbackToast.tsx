'use client';

import { COPY } from '@dead-air/shared';
import { useEffect } from 'react';
import { useGame } from '@/lib/game-store';

/**
 * Raises the text-fallback notice (COPY.voiceFallback) through the shared toast stack each time the
 * voice or provider path fails. Renders nothing itself; `failure` is the current failure key (or
 * null), and a new key raises a new notice.
 */
export function ProviderFallbackToast({ failure }: { failure: string | null }) {
  useEffect(() => {
    if (!failure) return;
    const { pushToast, dismissToast } = useGame.getState();
    const id = pushToast({ kind: 'info', message: COPY.voiceFallback });
    return () => dismissToast(id);
  }, [failure]);
  return null;
}
