import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** All-caps mono label with 0.12em tracking (PRD §2.4). */
export function Eyebrow({ className, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('font-mono text-xs uppercase tracking-[0.12em] text-bone-400', className)}
      {...rest}
    />
  );
}
