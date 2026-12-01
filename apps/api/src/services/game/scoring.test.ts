import { describe, expect, it } from 'vitest';
import { CLUE_IDS, type ClueId } from '@dead-air/shared';
import { case001 } from '../../scenarios/case-001';
import { buildReport, revealSections } from './scoring';

const startedAt = new Date('2026-01-01T00:00:00.000Z');
const endedAt = new Date('2026-01-01T00:07:12.600Z');
const discovered: ClueId[] = [
  'clue_917_broadcast',
  'clue_medical_window',
  'clue_audio_anomaly',
  'clue_access_log',
  'clue_study_entry',
];
const base = {
  scenario: case001,
  selectedSuspectId: 'mara' as const,
  discovered,
  questioned: ['soren', 'celia', 'soren'] as ('soren' | 'celia')[],
  startedAt,
  endedAt,
};

describe('buildReport', () => {
  it('closes the case when the murderer is selected', () => {
    const r = buildReport(base);
    expect(r.outcome).toBe('CASE_CLOSED');
    expect(r.selectedSuspectId).toBe('mara');
    expect(r.murdererId).toBe('mara');
    expect(r.cluesTotal).toBe(7);
    expect(r.cluesFound).toBe(4);
    expect(r.supportingTotal).toBe(4);
    expect(r.supportingFound).toBe(3);
    expect(r.suspectsQuestioned).toBe(2);
  });

  it('leaves the case unsolved on timeout or a wrong suspect', () => {
    expect(buildReport({ ...base, selectedSuspectId: null }).outcome).toBe('CASE_UNSOLVED');
    expect(buildReport({ ...base, selectedSuspectId: 'evelyn' }).outcome).toBe('CASE_UNSOLVED');
    expect(buildReport({ ...base, selectedSuspectId: null }).selectedSuspectId).toBeNull();
  });

  it('recaps only discovered investigation clues in canonical order', () => {
    const r = buildReport(base);
    const expected = CLUE_IDS.filter(
      (id) => discovered.includes(id) && !case001.clues.find((c) => c.id === id)?.alwaysAvailable,
    ).map((id) => case001.recap[id]);
    expect(r.recap).toEqual(expected);
    expect(r.recap).toHaveLength(4);
    expect(r.recap).not.toContain(case001.recap.clue_archive_theft);
  });

  it('rounds duration to whole seconds and carries the full timeline', () => {
    const r = buildReport(base);
    expect(r.durationSeconds).toBe(433);
    expect(r.timeline.length).toBe(case001.timeline.length);
  });
});

describe('revealSections', () => {
  it('returns the PRD 3.10 incorrect paragraphs verbatim', () => {
    expect(revealSections(case001, false)).toEqual([
      'Your accusation is recorded.',
      'The storm moved on. The five accounts remained. And the person who killed Silas Vane walked out of Vesper House without being named.',
      'The 9:17 message was never live. Silas was already dead. The archive access record placed Mara Quill in the Echo Room during the medical window.',
      'CASE UNSOLVED.',
    ]);
  });

  it('returns the correct sections and copies, not references', () => {
    const sections = revealSections(case001, true);
    expect(sections).toEqual(case001.solution.revealCorrect);
    expect(sections).not.toBe(case001.solution.revealCorrect);
  });
});
