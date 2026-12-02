'use client';

import { motion } from 'motion/react';
import { cn } from '@/lib/cn';

interface CinematicTextRevealProps {
  paragraphs: readonly string[];
  /** How many paragraphs are currently shown. */
  visible: number;
  reducedMotion: boolean;
  className?: string;
}

/** Paragraphs fade up one after another; the final line is the detective's charge. */
export function CinematicTextReveal({
  paragraphs,
  visible,
  reducedMotion,
  className,
}: CinematicTextRevealProps) {
  const last = paragraphs.length - 1;
  return (
    <div className={cn('space-y-5', className)} aria-live="polite">
      {paragraphs.slice(0, visible).map((text, index) => {
        const quote = text.startsWith('“');
        return (
          <motion.p
            key={index}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.8, ease: 'easeOut' }}
            className={cn(
              'font-display text-2xl leading-snug sm:text-3xl',
              quote ? 'italic text-brass-300' : 'text-bone-100',
              index === last && 'font-semibold',
            )}
          >
            {text}
          </motion.p>
        );
      })}
    </div>
  );
}
