import { cn } from '@/lib/cn';

export interface BrandMarkProps {
  size?: number;
  className?: string;
  /** Accessible name; omit for a decorative mark. */
  title?: string;
}

/**
 * Tape reel interrupted by a vertical silence gap; a waveform line runs into the gap and ends.
 * Strokes use currentColor so it works from 16px to 128px (brass by default).
 */
export function BrandMark({ size = 48, className, title }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      className={cn('text-brass-500', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {/* reel ring, split by a vertical silence gap; the right half has gone quiet */}
      <path d="M29 6 A26 26 0 0 0 29 58" strokeWidth="3" />
      <path d="M35 6 A26 26 0 0 1 35 58" strokeWidth="3" opacity="0.4" />
      {/* waveform that dies at the gap */}
      <path d="M10 32 h4 l2.5-8 l3.5 16 l3.5-12 l2 4 h3" strokeWidth="2" />
    </svg>
  );
}
