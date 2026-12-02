'use client';

import { COPY, type CharacterId, type PublicCharacter } from '@dead-air/shared';
import { cn } from '@/lib/cn';
import { SuspectCard } from './SuspectCard';

export interface SuspectRailProps {
  characters: PublicCharacter[];
  selected: CharacterId | null;
  interrogated: CharacterId[];
  evidenceSources: CharacterId[];
  onSelect: (id: CharacterId) => void;
  /** Vertical rail (tablet/desktop) or horizontal carousel (mobile). */
  variant: 'rail' | 'carousel';
  className?: string;
}

/** THE FIVE: all suspects, available from the start (PRD §4.3, §7.4). */
export function SuspectRail({
  characters,
  selected,
  interrogated,
  evidenceSources,
  onSelect,
  variant,
  className,
}: SuspectRailProps) {
  return (
    <nav aria-label={COPY.suspectRail} className={className}>
      {variant === 'rail' ? (
        <p className="mb-3 px-2 font-mono text-xs uppercase tracking-[0.12em] text-brass-500">
          {COPY.suspectRail}
        </p>
      ) : null}
      <ul
        className={cn(
          variant === 'rail'
            ? 'flex flex-col gap-1'
            : '-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pb-1 pt-1.5',
        )}
      >
        {characters.map((character) => (
          <li key={character.id}>
            <SuspectCard
              character={character}
              active={selected === character.id}
              questioned={interrogated.includes(character.id)}
              producedEvidence={evidenceSources.includes(character.id)}
              onSelect={() => onSelect(character.id)}
              variant={variant}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}
