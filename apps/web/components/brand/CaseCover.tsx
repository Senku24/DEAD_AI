import { cn } from '@/lib/cn';

export const CASE_TITLE = 'CASE 001 — THE LAST RECORDING';
export const CASE_LOGLINE = 'Five suspects. One dead man. Nine minutes to find the truth.';

/** Case-file label: brass rule, mono case number, and the logline (PRD §2.1). */
export function CaseCover({ className }: { className?: string }) {
  return (
    <div className={cn('max-w-md border-l border-brass-500/70 pl-4', className)}>
      <p className="font-mono text-xs uppercase tracking-[0.12em] text-brass-300">{CASE_TITLE}</p>
      <p className="mt-2 text-sm leading-relaxed text-bone-200 sm:text-base">{CASE_LOGLINE}</p>
    </div>
  );
}
