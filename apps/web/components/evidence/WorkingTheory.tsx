'use client';

import type { ClueId, PublicClue } from '@dead-air/shared';
import { useLayoutEffect, useRef, useState } from 'react';
import { MAX_PINNED, useGame } from '@/lib/game-store';

interface Line {
  key: string;
  d: string;
}

/**
 * Pinned clues (the working theory, at most three). Lines are drawn only between clues the player
 * links by hand: the game never suggests a connection.
 */
export function WorkingTheory({ clues }: { clues: PublicClue[] }) {
  const linked = useGame((s) => s.linked);
  const { togglePin, toggleLink } = useGame.getState();
  const refs = useRef(new Map<ClueId, HTMLLIElement>());
  const [lines, setLines] = useState<Line[]>([]);

  useLayoutEffect(() => {
    setLines(
      linked.flatMap(([a, b], index) => {
        const from = refs.current.get(a);
        const to = refs.current.get(b);
        if (!from || !to) return [];
        const y1 = from.offsetTop + from.offsetHeight / 2;
        const y2 = to.offsetTop + to.offsetHeight / 2;
        const bow = 10 + index * 6;
        return [{ key: `${a}-${b}`, d: `M12 ${y1} C ${12 - bow} ${y1}, ${12 - bow} ${y2}, 12 ${y2}` }];
      }),
    );
  }, [linked, clues]);

  const pairs = clues.flatMap((a, i) => clues.slice(i + 1).map((b) => [a, b] as const));
  const isLinked = (a: ClueId, b: ClueId) =>
    linked.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

  return (
    <section aria-label="Working theory" className="rounded-sm border border-line bg-ink-850/80 p-3">
      <h3 className="font-mono text-xs uppercase tracking-[0.12em] text-brass-500">
        Working theory{' '}
        <span className="tabular-nums text-bone-400">
          ({clues.length}/{MAX_PINNED})
        </span>
      </h3>
      <div className="relative mt-3">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-6 overflow-visible"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
        >
          {lines.map((line) => (
            <path key={line.key} d={line.d} className="text-brass-500" />
          ))}
        </svg>
        <ul className="flex flex-col gap-2 pl-8">
          {clues.map((clue) => (
            <li
              key={clue.id}
              ref={(node) => {
                if (node) refs.current.set(clue.id, node);
                else refs.current.delete(clue.id);
              }}
              className="flex items-center justify-between gap-2 border border-line bg-ink-900 pl-3"
            >
              <span className="font-display text-base leading-tight text-bone-100">{clue.title}</span>
              <button
                type="button"
                onClick={() => togglePin(clue.id)}
                aria-label={`Unpin ${clue.title}`}
                className="inline-flex size-11 shrink-0 items-center justify-center text-bone-400 hover:text-brass-300"
              >
                <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M5 5l10 10M15 5L5 15" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {pairs.length > 0 ? (
        <div className="mt-3 flex flex-col gap-1">
          {pairs.map(([a, b]) => (
            <button
              key={`${a.id}-${b.id}`}
              type="button"
              aria-pressed={isLinked(a.id, b.id)}
              onClick={() => toggleLink(a.id, b.id)}
              className="min-h-11 rounded-sm border border-line px-3 text-left font-mono text-[11px] uppercase tracking-[0.12em] text-bone-300 transition-colors duration-[220ms] ease-out hover:border-brass-500 aria-pressed:border-brass-500 aria-pressed:text-brass-300"
            >
              {isLinked(a.id, b.id) ? 'Linked' : 'Link'}: {a.title} &harr; {b.title}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
