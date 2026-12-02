'use client';

import type { PublicClue } from '@dead-air/shared';
import { motion } from 'motion/react';
import Image from 'next/image';
import { IMAGE_ASSETS, CLUE_IMAGE } from '@/lib/asset-manifest';
import { cn } from '@/lib/cn';
import { PresentEvidenceButton } from './PresentEvidenceButton';

export function clueImage(clue: PublicClue): string | null {
  if (clue.image && (clue.image.startsWith('/') || clue.image.startsWith('http'))) return clue.image;
  return CLUE_IMAGE[clue.id] ?? null;
}

/** Local clock time for an ISO discovery timestamp; anything unparseable stays as authored text. */
export function discoveryTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export interface EvidenceCardProps {
  clue: PublicClue;
  sourceName: string | null;
  pinned: boolean;
  /** Animate in (slide up 10px) — only for clues that arrive while the board is open. */
  entrance: boolean;
  reducedMotion: boolean;
  onOpen: () => void;
  onTogglePin: () => void;
  onPresented?: () => void;
}

/** Archival index card for one clue. No significance labels: every clue is presented equally. */
export function EvidenceCard({
  clue,
  sourceName,
  pinned,
  entrance,
  reducedMotion,
  onOpen,
  onTogglePin,
  onPresented,
}: EvidenceCardProps) {
  const image = clueImage(clue);
  const time = discoveryTime(clue.discoveredAt);

  return (
    <motion.li
      initial={entrance && !reducedMotion ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 0.61, 0.36, 1] }}
      style={{ backgroundImage: `url(${IMAGE_ASSETS.textures.archivalPaper})` }}
      className={cn(
        'rounded-sm border bg-cover bg-center p-3 text-ink-900 shadow-md shadow-ink-950/60',
        pinned ? 'border-brass-500' : 'border-bone-400/40',
      )}
    >
      <div className="flex gap-3">
        {image ? (
          <div className="relative size-16 shrink-0 overflow-hidden rounded-sm border border-ink-900/30 bg-ink-900/10">
            <Image src={image} alt="" fill sizes="64px" className="object-cover" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <h4 className="font-display text-lg font-semibold leading-tight text-ink-950">{clue.title}</h4>
          <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-900/70">
            {[sourceName ? `Source: ${sourceName}` : null, time ? `Found ${time}` : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-900">{clue.description}</p>
      {clue.annotation ? (
        <p className="mt-2 border-l-2 border-brass-500 pl-2 font-display text-[15px] italic leading-snug text-ink-900">
          {clue.annotation}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex min-h-11 items-center rounded-sm border border-ink-900/50 px-3 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-950 transition-colors duration-[220ms] ease-out hover:bg-ink-900/10"
        >
          Examine<span className="sr-only">: {clue.title}</span>
        </button>
        <button
          type="button"
          aria-pressed={pinned}
          onClick={onTogglePin}
          className={cn(
            'inline-flex min-h-11 items-center rounded-sm border px-3 font-mono text-[11px] uppercase tracking-[0.12em] transition-colors duration-[220ms] ease-out',
            pinned
              ? 'border-brass-500 bg-brass-500 text-ink-950'
              : 'border-ink-900/50 text-ink-950 hover:bg-ink-900/10',
          )}
        >
          {pinned ? 'Pinned' : 'Pin'}
          <span className="sr-only">: {clue.title}</span>
        </button>
        <PresentEvidenceButton clueId={clue.id} onPresented={onPresented} />
      </div>
    </motion.li>
  );
}
