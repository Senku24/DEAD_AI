'use client';

import { useGame } from '@/lib/game-store';

/** The night's timeline as given in the briefing; ranges are marked, times stay as authored text. */
export function TimelinePanel() {
  const timeline = useGame((s) => s.state?.timeline ?? []);

  if (timeline.length === 0) {
    return <p className="text-sm leading-relaxed text-bone-400">No timeline has been established.</p>;
  }

  return (
    <ol aria-label="Timeline" className="relative flex flex-col gap-4 border-l border-line pl-5">
      {timeline.map((entry) => (
        <li key={entry.id} className="relative">
          <span
            aria-hidden="true"
            className={
              entry.range
                ? 'absolute -left-[25px] top-1 h-4 w-1.5 rounded-sm bg-brass-500'
                : 'absolute -left-[26px] top-1.5 size-2 rounded-full border border-brass-500 bg-ink-900'
            }
          />
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-brass-300">
            {entry.time}
            {entry.range ? <span className="ml-2 text-bone-400">(range)</span> : null}
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-bone-200">{entry.label}</p>
        </li>
      ))}
    </ol>
  );
}
