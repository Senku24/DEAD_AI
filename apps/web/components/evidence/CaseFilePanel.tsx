'use client';

import { COPY } from '@dead-air/shared';
import { useId, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { useGame } from '@/lib/game-store';
import { DetectiveNotes } from './DetectiveNotes';
import { EvidenceBoard } from './EvidenceBoard';
import { TimelinePanel } from './TimelinePanel';

const TABS = ['EVIDENCE', 'TIMELINE', 'NOTES'] as const;
type Tab = (typeof TABS)[number];

export interface CaseFilePanelProps {
  /** False inside the drawer / sheet, whose own header already names the panel. */
  showHeading?: boolean;
  /** Fired after evidence is attached to the composer (the drawer closes itself). */
  onPresented?: () => void;
}

/** Case file: evidence board, timeline and notes (PRD §7.6). */
export function CaseFilePanel({ showHeading = true, onPresented }: CaseFilePanelProps) {
  const id = useId();
  const [tab, setTab] = useState<Tab>('EVIDENCE');
  const count = useGame((s) => s.state?.clues.length ?? 0);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (!next) return;
    setTab(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  };

  return (
    <section aria-label={COPY.evidencePanel} className="p-4">
      {showHeading ? (
        <h2 className="mb-3 font-mono text-xs uppercase tracking-[0.12em] text-brass-500">
          {COPY.evidencePanel} <span className="tabular-nums text-bone-400">({count})</span>
        </h2>
      ) : null}
      <div role="tablist" aria-label="Case file" className="mb-4 flex border-b border-line">
        {TABS.map((name, index) => (
          <button
            key={name}
            id={`${id}-tab-${name}`}
            type="button"
            role="tab"
            aria-selected={tab === name}
            aria-controls={`${id}-panel`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              '-mb-px min-h-11 flex-1 border-b-2 px-2 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors duration-[220ms] ease-out',
              tab === name
                ? 'border-brass-500 text-brass-300'
                : 'border-transparent text-bone-400 hover:text-bone-100',
            )}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`}>
        {tab === 'EVIDENCE' ? <EvidenceBoard onPresented={onPresented} /> : null}
        {tab === 'TIMELINE' ? <TimelinePanel /> : null}
        {tab === 'NOTES' ? <DetectiveNotes /> : null}
      </div>
    </section>
  );
}
