'use client';

import { COPY } from '@dead-air/shared';
import { useState } from 'react';
import { CaseFilePanel } from '@/components/evidence/CaseFilePanel';
import { EvidenceLiveRegion } from '@/components/evidence/EvidenceBoard';
import { CharacterStage } from '@/components/interrogation/CharacterStage';
import { Dialog } from '@/components/overlays/Dialog';
import { TimeWarning } from '@/components/overlays/TimeWarning';
import { ToastStack } from '@/components/overlays/ToastStack';
import { SuspectRail } from '@/components/suspects/SuspectRail';
import type { SessionEvents } from '@/hooks/use-session-events';
import { useGame } from '@/lib/game-store';
import { ConnectionStatus } from './ConnectionStatus';
import { GameTopBar } from './GameTopBar';

/**
 * Investigation layout (PRD §7.4, D9): three columns from 1100px; suspects + stage with the case
 * file as a side drawer from 640px; below that a single column with a suspect carousel and the
 * case file as a bottom sheet.
 */
export function GameShell({ events }: { events: SessionEvents }) {
  const [caseFileOpen, setCaseFileOpen] = useState(false);
  const state = useGame((s) => s.state);
  const selected = useGame((s) => s.selected);
  const { selectCharacter, openAccusation } = useGame.getState();
  if (!state) return null;

  const rail = (variant: 'rail' | 'carousel') => (
    <SuspectRail
      variant={variant}
      characters={state.characters}
      selected={selected}
      interrogated={state.interrogatedCharacterIds}
      evidenceSources={state.evidenceSourceCharacterIds}
      onSelect={selectCharacter}
    />
  );

  return (
    <div className="flex h-dvh flex-col bg-ink-950 text-bone-100">
      <GameTopBar
        demoMode={state.demoMode}
        accusationEmphasis={state.phase === 'EVIDENCE_REVIEW'}
        onAccuse={openAccusation}
        evidenceCount={state.clues.length}
        onOpenCaseFile={() => setCaseFileOpen(true)}
      />
      <ConnectionStatus state={events.state} onReconnect={events.reconnect} />
      {state.phase === 'EVIDENCE_REVIEW' ? (
        <div role="status" className="border-b border-line bg-ink-900 px-4 py-2 sm:px-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-brass-300">
            Evidence review
          </p>
          <p className="text-sm leading-snug text-bone-200">
            Weigh what you have. There may be time to revisit one suspect.
          </p>
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] sm:grid-cols-[232px_minmax(0,1fr)] desk:grid-cols-[256px_minmax(0,1fr)_340px]">
        <aside className="hidden overflow-y-auto border-r border-line bg-ink-900/60 p-3 sm:block">
          {rail('rail')}
        </aside>
        <div className="flex min-h-0 flex-col">
          <CharacterStage suspectsSlot={rail('carousel')} />
        </div>
        <aside aria-label="Case file" className="hidden overflow-y-auto border-l border-line bg-ink-900/60 desk:block">
          <CaseFilePanel />
        </aside>
      </div>

      <Dialog
        placement="drawer"
        open={caseFileOpen}
        onClose={() => setCaseFileOpen(false)}
        eyebrow="Case file"
        title={COPY.evidencePanel}
      >
        <div className="-mx-6 -my-5">
          <CaseFilePanel showHeading={false} onPresented={() => setCaseFileOpen(false)} />
        </div>
      </Dialog>
      <TimeWarning />
      <EvidenceLiveRegion />
      <ToastStack />
    </div>
  );
}
