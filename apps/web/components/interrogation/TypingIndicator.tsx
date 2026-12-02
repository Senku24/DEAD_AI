import { COPY } from '@dead-air/shared';

/** Three low-contrast pulses while the suspect considers a reply (PRD §2.6). */
export function TypingIndicator({ name }: { name: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-2">
      <span aria-hidden="true" className="flex items-center gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="typing-pulse size-1.5 rounded-full bg-bone-400/50"
            style={{ animationDelay: `${i * 220}ms` }}
          />
        ))}
      </span>
      <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
        <span className="sr-only">{name} — </span>
        {COPY.characterComposing}
      </span>
    </div>
  );
}
