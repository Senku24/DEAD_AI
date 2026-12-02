'use client';

import type { CharacterId } from '@dead-air/shared';
import { motion } from 'motion/react';
import Image from 'next/image';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';
import { cn } from '@/lib/cn';

/**
 * Large suspect portrait with a soft radial light (PRD §2.5). On selection it rises 6px while a
 * brass outline fades in (PRD §2.6); no movement under reduced motion.
 */
export function CharacterPortrait({
  characterId,
  name,
  reducedMotion,
  className,
}: {
  characterId: CharacterId;
  name: string;
  reducedMotion: boolean;
  className?: string;
}) {
  return (
    <div className={cn('relative shrink-0', className)}>
      <div
        aria-hidden="true"
        className="absolute -inset-6 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--brass-300)_18%,transparent),transparent)]"
      />
      <motion.div
        key={characterId}
        initial={reducedMotion ? false : { y: 6, opacity: 0.6 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: reducedMotion ? 0 : 0.3, ease: [0.22, 0.61, 0.36, 1] }}
        className="relative h-full w-full overflow-hidden rounded-sm border border-brass-500/60 bg-ink-800 shadow-xl shadow-ink-950/80"
      >
        <Image
          src={IMAGE_ASSETS.characters[characterId]}
          alt={`Portrait of ${name}`}
          fill
          priority
          sizes="(min-width: 1100px) 220px, (min-width: 640px) 160px, 96px"
          className="object-cover"
        />
      </motion.div>
    </div>
  );
}
