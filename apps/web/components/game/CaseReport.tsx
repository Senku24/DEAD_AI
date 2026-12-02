'use client';

import {
  CHARACTER_IDS,
  COPY,
  type CaseReport as CaseReportData,
  type CharacterId,
  type ConversationMessage,
  type PublicCharacter,
} from '@dead-air/shared';
import { useState } from 'react';
import { Dialog } from '@/components/overlays/Dialog';
import { Button, Eyebrow, Panel } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface CaseReportProps {
  report: CaseReportData;
  /** Names for the five; falls back to the character id when the session state is unavailable. */
  characters: PublicCharacter[] | null;
  /** `null` when transcripts could not be loaded. */
  transcripts: Record<CharacterId, ConversationMessage[]> | null;
  onReopen: () => void;
  onDelete: () => void;
  busy: 'reopen' | 'delete' | null;
  error: string | null;
}

const titleCase = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-line pt-3">
      <dt className="font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">{label}</dt>
      <dd className="mt-1 font-display text-2xl text-bone-100 tabular-nums">{value}</dd>
    </div>
  );
}

/** Screen 08 (PRD §7.9): the case file after the reveal. */
export function CaseReport({ report, characters, transcripts, onReopen, onDelete, busy, error }: CaseReportProps) {
  const [tab, setTab] = useState<CharacterId>(CHARACTER_IDS[0]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const nameOf = (id: CharacterId) => characters?.find((c) => c.id === id)?.name ?? titleCase(id);
  const closed = report.outcome === 'CASE_CLOSED';
  const messages = transcripts?.[tab] ?? [];

  return (
    <main className="min-h-dvh bg-ink-950 px-4 py-10 text-bone-100 sm:px-10">
      <div className="mx-auto max-w-[860px]">
        <Eyebrow className="text-brass-500">Case 001 / Case report</Eyebrow>
        <h1
          className={cn(
            'mt-3 font-display text-5xl font-medium tracking-tight sm:text-6xl',
            closed ? 'text-brass-300' : 'text-bone-200',
          )}
        >
          {closed ? COPY.correctOutcome : COPY.incorrectOutcome}
        </h1>

        <dl className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          <Stat
            label="You accused"
            value={report.selectedSuspectId ? nameOf(report.selectedSuspectId) : 'No accusation — time expired'}
          />
          <Stat label="The killer" value={nameOf(report.murdererId)} />
          <Stat label="Completion time" value={formatDuration(report.durationSeconds)} />
          <Stat label="Evidence collected" value={`${report.cluesFound} / ${report.cluesTotal}`} />
          <Stat label="Supporting evidence" value={`${report.supportingFound} / ${report.supportingTotal}`} />
          <Stat label="Suspects questioned" value={`${report.suspectsQuestioned} / ${CHARACTER_IDS.length}`} />
        </dl>

        <section aria-labelledby="recap-h" className="mt-12">
          <h2 id="recap-h" className="font-display text-3xl">
            Your investigation
          </h2>
          {report.recap.length > 0 ? (
            <ul className="mt-4 list-disc space-y-2 pl-5 leading-relaxed text-bone-200">
              {report.recap.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-bone-400">No evidence was entered into the file.</p>
          )}
        </section>

        <section aria-labelledby="timeline-h" className="mt-12">
          <h2 id="timeline-h" className="font-display text-3xl">
            What happened
          </h2>
          <ol className="mt-4 divide-y divide-line border-y border-line">
            {report.timeline.map((entry) => (
              <li key={entry.id} className="grid grid-cols-[96px_minmax(0,1fr)] gap-4 py-3 sm:grid-cols-[132px_minmax(0,1fr)]">
                <span className="font-mono text-xs uppercase tracking-[0.08em] text-brass-300">
                  {entry.time}
                  {entry.range ? <span className="sr-only"> (approximate range)</span> : null}
                </span>
                <span className="text-sm leading-relaxed text-bone-200">{entry.label}</span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="transcripts-h" className="mt-12">
          <h2 id="transcripts-h" className="font-display text-3xl">
            Transcripts
          </h2>
          <p className="mt-1 text-sm text-bone-400">Your conversations from this session only.</p>
          {transcripts ? (
            <>
              <div role="tablist" aria-label="Suspect transcripts" className="mt-4 flex flex-wrap gap-2">
                {CHARACTER_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls="transcript-panel"
                    onClick={() => setTab(id)}
                    className={cn(
                      'min-h-11 rounded-sm border px-4 font-mono text-xs uppercase tracking-[0.12em] transition-colors duration-[220ms] ease-out',
                      tab === id
                        ? 'border-brass-500 text-brass-300'
                        : 'border-line text-bone-200 hover:border-storm-500',
                    )}
                  >
                    {nameOf(id)}
                  </button>
                ))}
              </div>
              <Panel
                role="tabpanel"
                id="transcript-panel"
                aria-labelledby={`tab-${tab}`}
                className="mt-3 max-h-96 space-y-4 overflow-y-auto bg-ink-900/80 p-4"
              >
                {messages.length === 0 ? (
                  <p className="text-sm text-bone-400">You did not question {nameOf(tab)}.</p>
                ) : (
                  messages.map((m) => (
                    <p key={m.id} className="text-sm leading-relaxed">
                      <span className="mr-2 font-mono text-[11px] uppercase tracking-[0.12em] text-brass-300">
                        {m.role === 'USER' ? 'You' : nameOf(tab)}
                      </span>
                      <span className="text-bone-200">{m.content}</span>
                    </p>
                  ))
                )}
              </Panel>
            </>
          ) : (
            <p className="mt-4 text-sm text-bone-400">Transcripts are unavailable right now.</p>
          )}
        </section>

        <div className="mt-14 flex flex-wrap items-center gap-3 border-t border-line pt-8">
          <Button
            onClick={onReopen}
            aria-busy={busy === 'reopen'}
            disabled={busy !== null}
            className="min-h-12 px-8 tracking-[0.12em]"
          >
            REOPEN CASE
          </Button>
          <Button
            variant="secondary"
            onClick={() => setConfirmOpen(true)}
            disabled={busy !== null}
            className="min-h-12 px-6"
          >
            Delete case data
          </Button>
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-signal-300">
            {error}
          </p>
        ) : null}
      </div>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)} eyebrow="Privacy" title="Delete case data?">
        <p className="text-sm leading-relaxed text-bone-200">
          This permanently deletes this session, your transcripts and your evidence records. It cannot be undone.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button
            variant="danger"
            onClick={() => {
              setConfirmOpen(false);
              onDelete();
            }}
          >
            Delete case data
          </Button>
          <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </main>
  );
}
