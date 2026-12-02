import { cn } from '@/lib/cn';

export type NarrationMode = 'read' | 'listen';

const OPTIONS: Array<{ mode: NarrationMode; label: string }> = [
  { mode: 'read', label: 'READ' },
  { mode: 'listen', label: 'LISTEN' },
];

interface NarrationToggleProps {
  mode: NarrationMode;
  onChange: (mode: NarrationMode) => void;
  disabled?: boolean;
}

/** READ / LISTEN switch for the opening narration (PRD §7.3). */
export function NarrationToggle({ mode, onChange, disabled = false }: NarrationToggleProps) {
  return (
    <div role="group" aria-label="Narration" className="inline-flex rounded-sm border border-line">
      {OPTIONS.map(({ mode: value, label }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(value)}
            className={cn(
              'min-h-11 min-w-20 px-4 font-mono text-xs uppercase tracking-[0.12em] transition-colors duration-[220ms] ease-out disabled:cursor-not-allowed disabled:opacity-50',
              active ? 'bg-brass-500 text-ink-950' : 'text-bone-200 hover:text-brass-300',
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
