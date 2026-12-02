import { Eyebrow } from '@/components/ui';

const EVENTS = [
  { time: '8:50', label: 'Silas gathers five guests at Vesper House' },
  { time: '9:17', label: 'The mansion speakers crackle to life' },
  { time: '9:24', label: 'The listening room door is forced open' },
] as const;

/** Vertical strip of the night's three fixed points; desktop only (PRD §7.3). */
export function BriefingTimeline() {
  return (
    <aside className="hidden desk:block" aria-label="The night">
      <Eyebrow>THE NIGHT</Eyebrow>
      <ol aria-label="Timeline of the night" className="mt-5 border-l border-line">
        {EVENTS.map(({ time, label }) => (
          <li key={time} className="relative pb-10 pl-6 last:pb-0">
            <span aria-hidden="true" className="absolute -left-[5px] top-2 size-[9px] rounded-full bg-brass-500" />
            <p className="font-mono text-lg tracking-[0.08em] text-brass-300">{time} PM</p>
            <p className="mt-1 max-w-[16rem] text-sm leading-relaxed text-bone-200">{label}</p>
          </li>
        ))}
      </ol>
    </aside>
  );
}
