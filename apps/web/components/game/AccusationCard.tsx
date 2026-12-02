'use client';

import type { PublicCharacter } from '@dead-air/shared';
import Image from 'next/image';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { cn } from '@/lib/cn';

export interface AccusationCardProps {
  character: PublicCharacter;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}

/** One of the five accusation cards (PRD §7.7): large portrait, name, role; brass border when chosen. */
export function AccusationCard({ character, selected, disabled, onSelect }: AccusationCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'group flex w-full flex-col overflow-hidden rounded-sm border-2 bg-ink-900/80 text-left transition-[transform,border-color] duration-[260ms] ease-out disabled:cursor-not-allowed',
        selected ? '-translate-y-1 border-brass-500' : 'border-line hover:border-storm-500',
      )}
    >
      <span className="relative block aspect-[3/4] w-full bg-ink-800">
        <Image
          src={IMAGE_ASSETS.characters[character.id]}
          alt=""
          fill
          sizes="(min-width: 1100px) 220px, (min-width: 640px) 30vw, 45vw"
          className="object-cover"
        />
      </span>
      <span className="block px-3 py-3">
        <span className="block font-display text-xl font-medium leading-tight text-bone-100">
          {character.name}
        </span>
        <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
          {character.role}
        </span>
      </span>
    </button>
  );
}
