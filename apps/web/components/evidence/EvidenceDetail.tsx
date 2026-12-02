'use client';

import type { PublicClue } from '@dead-air/shared';
import Image from 'next/image';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { clueImage, discoveryTime } from './EvidenceCard';
import { PresentEvidenceButton } from './PresentEvidenceButton';

export interface EvidenceDetailProps {
  clue: PublicClue;
  sourceName: string | null;
  pinned: boolean;
  onBack: () => void;
  onTogglePin: () => void;
  onPresented?: () => void;
}

/** Full view of one piece of evidence with the pin and present actions. */
export function EvidenceDetail({
  clue,
  sourceName,
  pinned,
  onBack,
  onTogglePin,
  onPresented,
}: EvidenceDetailProps) {
  const image = clueImage(clue);
  const time = discoveryTime(clue.discoveredAt);

  return (
    <article aria-labelledby="evidence-detail-title" className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-11 w-fit items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-bone-300 transition-colors duration-[220ms] ease-out hover:text-brass-300"
      >
        <span aria-hidden="true">&larr;</span> Back to evidence
      </button>
      <div
        style={{ backgroundImage: `url(${IMAGE_ASSETS.textures.archivalPaper})` }}
        className="rounded-sm border border-bone-400/40 bg-cover bg-center p-4 text-ink-900 shadow-md shadow-ink-950/60"
      >
        {image ? (
          <div className="relative mb-3 aspect-[4/3] w-full overflow-hidden rounded-sm border border-ink-900/30 bg-ink-900/10">
            <Image src={image} alt="" fill sizes="340px" className="object-cover" />
          </div>
        ) : null}
        <h3 id="evidence-detail-title" className="font-display text-2xl font-semibold leading-tight text-ink-950">
          {clue.title}
        </h3>
        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-900/70">
          {[sourceName ? `Source: ${sourceName}` : null, time ? `Found ${time}` : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-900">{clue.description}</p>
        {clue.annotation ? (
          <p className="mt-3 border-l-2 border-brass-500 pl-3 font-display text-base italic leading-snug text-ink-900">
            {clue.annotation}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <button
          type="button"
          aria-pressed={pinned}
          onClick={onTogglePin}
          className="inline-flex min-h-11 items-center rounded-sm border border-line px-4 font-mono text-[11px] uppercase tracking-[0.12em] text-bone-100 transition-colors duration-[220ms] ease-out hover:border-brass-500 hover:text-brass-300 aria-pressed:border-brass-500 aria-pressed:text-brass-300"
        >
          {pinned ? 'Unpin from theory' : 'Pin to theory'}
        </button>
        <PresentEvidenceButton clueId={clue.id} onPresented={onPresented} />
      </div>
    </article>
  );
}
