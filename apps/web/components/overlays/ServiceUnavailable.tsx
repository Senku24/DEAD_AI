'use client';

import { COPY } from '@dead-air/shared';
import { Button, Eyebrow, Panel } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface ServiceUnavailableProps {
  onRetry: () => void;
  /** `page` fills the screen (play load); `panel` sits inside an existing scene (landing). */
  variant?: 'page' | 'panel';
  className?: string;
}

/** Designed service-unavailable state (PRD §12.4): in-world wording, never a raw error. */
export function ServiceUnavailable({ onRetry, variant = 'panel', className }: ServiceUnavailableProps) {
  const panel = (
    <Panel role="alert" className={cn('max-w-md bg-ink-850/90 p-6', variant === 'panel' && 'p-5', className)}>
      <Eyebrow className="text-signal-300">LINE DOWN</Eyebrow>
      <p className="mt-2 text-sm leading-relaxed text-bone-200">{COPY.connectionError}</p>
      <Button variant="secondary" onClick={onRetry} className="mt-4 tracking-[0.12em]">
        TRY AGAIN
      </Button>
    </Panel>
  );
  if (variant === 'panel') return panel;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-950 px-4 text-bone-100">{panel}</main>
  );
}
