'use client';

import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { MusicToggle } from '@/components/ui/MusicToggle';
import { useSettings } from '@/lib/settings-store';
import { FilmGrain } from './FilmGrain';

/** Global frame: applies persisted accessibility settings to <html> and renders the grain overlay. */
export function AppShell({ children }: { children: ReactNode }) {
  const reducedMotion = useSettings((s) => s.reducedMotion);
  const textSize = useSettings((s) => s.textSize);
  const pathname = usePathname() ?? '';
  // The play and briefing screens place the toggle in their own top bars.
  const inlineToggle = pathname.includes('/play/') || pathname.endsWith('/briefing');

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.reducedMotion = String(reducedMotion);
    root.dataset.textSize = textSize;
  }, [reducedMotion, textSize]);

  return (
    <>
      {children}
      {inlineToggle ? null : <MusicToggle className="fixed right-3 top-3 z-40 bg-ink-950/60 backdrop-blur-sm" />}
      <FilmGrain />
    </>
  );
}
