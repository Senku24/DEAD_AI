'use client';

import { useEffect, type ReactNode } from 'react';
import { useSettings } from '@/lib/settings-store';
import { FilmGrain } from './FilmGrain';

/** Global frame: applies persisted accessibility settings to <html> and renders the grain overlay. */
export function AppShell({ children }: { children: ReactNode }) {
  const reducedMotion = useSettings((s) => s.reducedMotion);
  const textSize = useSettings((s) => s.textSize);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reducedMotion = String(reducedMotion);
    root.dataset.textSize = textSize;
  }, [reducedMotion, textSize]);

  return (
    <>
      {children}
      <FilmGrain />
    </>
  );
}
