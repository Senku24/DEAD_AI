'use client';

import { COPY } from '@dead-air/shared';
import { Dialog } from './Dialog';

const RULES: Array<{ title: string; body: string }> = [
  {
    title: 'Nine minutes',
    body: 'The case runs about nine minutes from first question to final verdict. Once questioning begins, the clock does not stop.',
  },
  {
    title: 'Five suspects',
    body: 'Five people were inside Vesper House the night Silas Vane died. Question any of them, in any order.',
  },
  {
    title: 'Text or voice',
    body: 'Type your question, or hold to speak. Every answer appears as text; you choose whether to hear it.',
  },
  {
    title: 'Collect evidence',
    body: 'Press on the right detail and evidence surfaces. It is entered into your case file automatically.',
  },
  {
    title: 'Present evidence',
    body: `Use ${COPY.evidenceAction} to put a piece of evidence in front of a suspect and test their story.`,
  },
  {
    title: 'One accusation',
    body: 'When you are ready, or when time runs out, name the killer. You get a single accusation, and it is final.',
  },
];

export function HowToPlayDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="How to play" eyebrow="CASE 001 — BRIEFING NOTES">
      <ol className="space-y-4">
        {RULES.map((rule, index) => (
          <li key={rule.title} className="grid grid-cols-[2rem_1fr] gap-3">
            <span aria-hidden="true" className="pt-0.5 font-mono text-xs tracking-[0.12em] text-brass-500">
              {String(index + 1).padStart(2, '0')}
            </span>
            <div>
              <h3 className="font-sans text-sm font-semibold tracking-wide text-bone-100">{rule.title}</h3>
              <p className="text-sm leading-relaxed text-bone-200">{rule.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-bone-400">
        The suspects are AI-driven fictional characters. They are not conscious or sentient, and every
        person and event in this case is invented.
      </p>
    </Dialog>
  );
}
