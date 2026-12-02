'use client';

import { COPY, type ClueId, type PublicClue } from '@dead-air/shared';
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { MAX_PINNED, useGame } from '@/lib/game-store';
import { EvidenceCard } from './EvidenceCard';
import { EvidenceDetail } from './EvidenceDetail';
import { WorkingTheory } from './WorkingTheory';

/**
 * Screen-reader announcement of new evidence ("Evidence added: {title}"). Mounted once by the game
 * shell so it keeps announcing while the case file is closed. Clues already held on mount are silent.
 */
export function EvidenceLiveRegion() {
  const clues = useGame((s) => s.state?.clues);
  const seen = useRef<Set<ClueId> | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!clues) return;
    if (seen.current === null) {
      seen.current = new Set(clues.map((c) => c.id));
      return;
    }
    const known = seen.current;
    const fresh = clues.filter((c) => !known.has(c.id));
    if (fresh.length === 0) return;
    for (const clue of fresh) known.add(clue.id);
    setMessage(`Evidence added: ${fresh.map((c) => c.title).join(', ')}`);
  }, [clues]);

  return (
    <div aria-live="polite" role="status" className="sr-only">
      {message}
    </div>
  );
}

function Section({
  heading,
  clues,
  render,
}: {
  heading: string;
  clues: PublicClue[];
  render: (clue: PublicClue) => React.ReactNode;
}) {
  if (clues.length === 0) return null;
  return (
    <section aria-label={heading}>
      <h3 className="mb-2 font-mono text-xs uppercase tracking-[0.12em] text-bone-400">{heading}</h3>
      <ul className="flex flex-col gap-3">{clues.map(render)}</ul>
    </section>
  );
}

/** EVIDENCE tab: nudge, working theory, known facts and collected evidence, with a detail view. */
export function EvidenceBoard({ onPresented }: { onPresented?: () => void }) {
  const reducedMotion = useReducedMotion();
  const clues = useGame((s) => s.state?.clues ?? []);
  const characters = useGame((s) => s.state?.characters);
  const phase = useGame((s) => s.state?.phase);
  const nudge = useGame((s) => s.state?.nudge ?? null);
  const nudgeDismissed = useGame((s) => s.nudgeDismissed);
  const pinned = useGame((s) => s.pinned);
  const { togglePin, dismissNudge } = useGame.getState();
  const [openId, setOpenId] = useState<ClueId | null>(null);
  const [notice, setNotice] = useState('');
  const initialIds = useRef<Set<ClueId>>(new Set(clues.map((c) => c.id)));

  useEffect(() => {
    if (notice === '') return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const sourceName = (clue: PublicClue) =>
    clue.sourceCharacterId
      ? (characters?.find((c) => c.id === clue.sourceCharacterId)?.name ?? null)
      : null;

  const pin = (clueId: ClueId) => {
    if (!pinned.includes(clueId) && pinned.length >= MAX_PINNED) {
      setNotice(`${MAX_PINNED} clues are already pinned. Unpin one to pin another.`);
      return;
    }
    setNotice('');
    togglePin(clueId);
  };

  const open = openId ? clues.find((c) => c.id === openId) : undefined;
  if (open) {
    return (
      <EvidenceDetail
        clue={open}
        sourceName={sourceName(open)}
        pinned={pinned.includes(open.id)}
        onBack={() => setOpenId(null)}
        onTogglePin={() => pin(open.id)}
        onPresented={onPresented}
      />
    );
  }

  const pinnedClues = pinned.flatMap((id) => clues.find((c) => c.id === id) ?? []);
  const card = (clue: PublicClue) => (
    <EvidenceCard
      key={clue.id}
      clue={clue}
      sourceName={sourceName(clue)}
      pinned={pinned.includes(clue.id)}
      entrance={!initialIds.current.has(clue.id)}
      reducedMotion={reducedMotion}
      onOpen={() => setOpenId(clue.id)}
      onTogglePin={() => pin(clue.id)}
      onPresented={onPresented}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      {phase === 'EVIDENCE_REVIEW' && nudge && !nudgeDismissed ? (
        <div className="flex items-start gap-2 rounded-sm border border-line bg-ink-850 pl-3">
          <p className="py-3 text-sm leading-snug text-bone-200">{nudge}</p>
          <button
            type="button"
            onClick={dismissNudge}
            aria-label="Dismiss note"
            className="inline-flex size-11 shrink-0 items-center justify-center text-bone-400 hover:text-brass-300"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
      ) : null}

      <p role="status" className="min-h-0 font-mono text-[11px] uppercase tracking-[0.12em] text-signal-300 empty:hidden">
        {notice}
      </p>

      {pinnedClues.length > 0 ? <WorkingTheory clues={pinnedClues} /> : null}

      {clues.length === 0 ? (
        <p className="text-sm leading-relaxed text-bone-400">{COPY.evidenceEmpty}</p>
      ) : (
        <>
          <Section heading="Known facts" clues={clues.filter((c) => c.alwaysAvailable)} render={card} />
          <Section heading="Collected evidence" clues={clues.filter((c) => !c.alwaysAvailable)} render={card} />
        </>
      )}
    </div>
  );
}
