'use client';

import { COPY } from '@dead-air/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LeaveCaseDialog } from '@/components/overlays/LeaveCaseDialog';
import { SettingsDialog } from '@/components/overlays/SettingsDialog';
import { MusicToggle } from '@/components/ui/MusicToggle';
import { cn } from '@/lib/cn';
import { DemoBadge } from './DemoBadge';
import { GameTimer } from './GameTimer';

export interface GameTopBarProps {
  demoMode: boolean;
  /** Evidence review has begun: the accusation becomes the primary action. */
  accusationEmphasis: boolean;
  onAccuse: () => void;
  evidenceCount: number;
  /** Opens the case file drawer / sheet (below the three-column breakpoint). */
  onOpenCaseFile: () => void;
}

/** Top bar (PRD §7.4): case title, always-visible timer, accusation, case file and settings. */
export function GameTopBar({
  demoMode,
  accusationEmphasis,
  onAccuse,
  evidenceCount,
  onOpenCaseFile,
}: GameTopBarProps) {
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  return (
    <header className="border-b border-line bg-ink-950/90">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3 desk:flex-none">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-bone-200">
            DEAD AIR <span className="text-storm-500">/</span> CASE 001
          </p>
          {demoMode ? <DemoBadge className="hidden md:inline-flex" /> : null}
        </div>

        <GameTimer className="order-last w-full justify-center sm:order-none sm:w-auto desk:flex-1" />

        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onAccuse}
            aria-label={COPY.accusationCta}
            className={cn(
              'inline-flex min-h-11 items-center rounded-sm px-3 font-mono text-xs uppercase tracking-[0.12em] transition-colors duration-[260ms] ease-out sm:px-4',
              accusationEmphasis
                ? 'bg-brass-500 text-ink-950 hover:bg-brass-300'
                : 'border border-line text-bone-200 hover:border-brass-500 hover:text-brass-300',
            )}
          >
            <span aria-hidden="true" className="sm:hidden">
              Accuse
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              {COPY.accusationCta}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenCaseFile}
            className="inline-flex min-h-11 items-center gap-2 rounded-sm px-3 font-mono text-xs uppercase tracking-[0.12em] text-bone-200 transition-colors duration-[220ms] ease-out hover:text-brass-300 desk:hidden"
          >
            Case file
            <span className="tabular-nums text-brass-300">({evidenceCount})</span>
          </button>
          <MusicToggle />
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Audio and settings"
            className="inline-flex size-11 items-center justify-center rounded-sm text-bone-400 transition-colors duration-[220ms] ease-out hover:text-brass-300"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
              <path d="M3 6h9M15 6h2M3 14h2M8 14h9" />
              <circle cx="13.5" cy="6" r="1.5" />
              <circle cx="6.5" cy="14" r="1.5" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setLeaveOpen(true)}
            aria-label="Leave case"
            className="inline-flex size-11 items-center justify-center rounded-sm text-bone-400 transition-colors duration-[220ms] ease-out hover:text-brass-300"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3M12 6.5 15.5 10 12 13.5M15.5 10H8" />
            </svg>
          </button>
        </div>
      </div>
      {demoMode ? (
        <div className="border-t border-line px-4 py-1.5 md:hidden">
          <DemoBadge />
        </div>
      ) : null}
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <LeaveCaseDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onLeave={() => {
          setLeaveOpen(false);
          router.push('/');
        }}
      />
    </header>
  );
}
