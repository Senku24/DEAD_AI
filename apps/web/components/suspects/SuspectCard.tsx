'use client';

import type { PublicCharacter } from '@dead-air/shared';
import Image from 'next/image';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { cn } from '@/lib/cn';

export interface SuspectCardProps {
  character: PublicCharacter;
  active: boolean;
  /** The player has put at least one question to them. */
  questioned: boolean;
  /** Their conversation has produced evidence. */
  producedEvidence: boolean;
  onSelect: () => void;
  variant: 'rail' | 'carousel';
}

/** One suspect in the rail (PRD §7.4): portrait, name, role, questioned dot, evidence marker. */
export function SuspectCard({
  character,
  active,
  questioned,
  producedEvidence,
  onSelect,
  variant,
}: SuspectCardProps) {
  const status = [questioned ? 'questioned' : null, producedEvidence ? 'evidence found' : null]
    .filter(Boolean)
    .join(', ');

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={`${character.name}, ${character.role}${status ? ` — ${status}` : ''}`}
      className={cn(
        'group relative flex items-center gap-3 rounded-sm border text-left transition-[transform,border-color,background-color] duration-[260ms] ease-out',
        variant === 'rail' ? 'w-full p-2' : 'w-36 shrink-0 snap-start flex-col p-2 text-center',
        active
          ? '-translate-y-1 border-brass-500/80 bg-ink-850'
          : 'border-transparent hover:border-line hover:bg-ink-850/60',
      )}
    >
      <span
        className={cn(
          'relative shrink-0 overflow-hidden rounded-sm bg-ink-800',
          variant === 'rail' ? 'h-16 w-12' : 'h-24 w-20',
        )}
      >
        <Image
          src={IMAGE_ASSETS.characters[character.id]}
          alt=""
          fill
          sizes="80px"
          className={cn(
            'object-cover transition-[filter] duration-[260ms] ease-out',
            active ? 'grayscale-0' : 'grayscale-[35%] group-hover:grayscale-0',
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-display text-lg leading-tight text-bone-100">{character.name}</span>
          {questioned ? (
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-bone-400" />
          ) : null}
        </span>
        <span className="block truncate font-mono text-[10px] uppercase tracking-[0.12em] text-bone-400">
          {character.role}
        </span>
        {producedEvidence ? (
          <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.12em] text-brass-300">
            <span aria-hidden="true">◆ </span>Evidence
          </span>
        ) : null}
      </span>
    </button>
  );
}
