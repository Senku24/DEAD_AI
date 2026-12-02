'use client';

import { COPY } from '@dead-air/shared';
import { useGame } from '@/lib/game-store';

/**
 * Right-hand case file region: the evidence count and the clues entered so far. Task 27 replaces
 * this region with the full case file panel (tabs, pinning, presenting evidence).
 */
export function CaseFileSlot({ showHeading = true }: { showHeading?: boolean }) {
  const clues = useGame((s) => s.state?.clues);
  const characters = useGame((s) => s.state?.characters);
  const list = clues ?? [];
  const nameOf = (id: string | null) =>
    id ? (characters?.find((c) => c.id === id)?.name ?? null) : null;

  return (
    <section aria-label={COPY.evidencePanel} className="p-4">
      {showHeading ? (
        <h2 className="font-mono text-xs uppercase tracking-[0.12em] text-brass-500">
          {COPY.evidencePanel} <span className="tabular-nums text-bone-400">({list.length})</span>
        </h2>
      ) : (
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
          Evidence <span className="tabular-nums">({list.length})</span>
        </p>
      )}
      {list.length === 0 ? (
        <p className="mt-4 text-sm leading-relaxed text-bone-400">{COPY.evidenceEmpty}</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {list.map((clue) => {
            const source = nameOf(clue.sourceCharacterId);
            return (
              <li key={clue.id} className="rounded-sm border border-line bg-ink-900/80 p-3">
                <p className="font-display text-lg leading-tight text-bone-100">{clue.title}</p>
                {source ? (
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-bone-400">
                    From {source}
                  </p>
                ) : null}
                <p className="mt-2 text-sm leading-relaxed text-bone-200">{clue.description}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
