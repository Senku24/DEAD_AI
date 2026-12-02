import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

/** Raised surface with a thin warm border (PRD §2.5). */
export function Panel({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-sm border border-line bg-ink-850', className)} {...rest} />;
}
