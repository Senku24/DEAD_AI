import { cn } from '@/lib/cn';

/** D11: shown whenever replies come from the scripted demo provider instead of the model. */
export function DemoBadge({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        'inline-flex items-center rounded-sm border border-brass-500/60 px-2 py-1 font-mono text-[10px] uppercase leading-tight tracking-[0.12em] text-brass-300',
        className,
      )}
    >
      DEMO MODE — scripted responses, not AI
    </p>
  );
}
