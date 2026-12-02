'use client';

import { useId, useState } from 'react';
import { MAX_NOTE_CHARS, MAX_NOTES, useGame } from '@/lib/game-store';

const fieldClass =
  'w-full resize-none rounded-sm border border-line bg-ink-850 px-3 py-2.5 text-[15px] leading-6 text-bone-100 placeholder:text-bone-400/70 transition-colors duration-[220ms] ease-out focus:border-brass-500 focus:outline-none';

/** Private jottings: up to 3 notes of 180 characters. Kept on this device only; never sent to a suspect. */
export function DetectiveNotes() {
  const id = useId();
  const notes = useGame((s) => s.notes);
  const { addNote, updateNote, removeNote } = useGame.getState();
  const [draft, setDraft] = useState('');
  const full = notes.length >= MAX_NOTES;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-bone-400">
        Your own notes. They stay on this device and are never shown to a suspect.
      </p>
      {notes.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {notes.map((note, index) => (
            <li key={index}>
              <label htmlFor={`${id}-note-${index}`} className="sr-only">
                Note {index + 1}
              </label>
              <textarea
                id={`${id}-note-${index}`}
                value={note}
                rows={3}
                maxLength={MAX_NOTE_CHARS}
                onChange={(event) => updateNote(index, event.target.value)}
                className={fieldClass}
              />
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] tracking-[0.08em] text-bone-400">
                  {note.length} / {MAX_NOTE_CHARS}
                </span>
                <button
                  type="button"
                  onClick={() => removeNote(index)}
                  className="inline-flex min-h-11 items-center px-2 font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400 hover:text-brass-300"
                >
                  Remove<span className="sr-only"> note {index + 1}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? (
        <p role="status" className="font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
          {MAX_NOTES} notes kept. Remove one to write another.
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim() === '') return;
            addNote(draft);
            setDraft('');
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor={`${id}-new`} className="font-mono text-xs uppercase tracking-[0.12em] text-bone-400">
            New note
          </label>
          <textarea
            id={`${id}-new`}
            value={draft}
            rows={3}
            maxLength={MAX_NOTE_CHARS}
            onChange={(event) => setDraft(event.target.value.slice(0, MAX_NOTE_CHARS))}
            className={fieldClass}
          />
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] tracking-[0.08em] text-bone-400">
              {draft.length} / {MAX_NOTE_CHARS}
            </span>
            <button
              type="submit"
              disabled={draft.trim() === ''}
              className="inline-flex min-h-11 items-center rounded-sm border border-brass-500 px-4 font-mono text-[11px] uppercase tracking-[0.12em] text-brass-300 transition-colors duration-[220ms] ease-out hover:bg-brass-500 hover:text-ink-950 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-brass-300"
            >
              Add note
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
