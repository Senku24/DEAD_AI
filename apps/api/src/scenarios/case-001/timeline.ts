import { TIMING, type PhaseDefinition, type TimelineEvent } from '@dead-air/shared';

/**
 * Player-facing timeline (PRD §3.4 subset). Three entries are public from the start; the rest
 * appear only once the named clue is discovered. Labels are spoiler-safe.
 */
export const timeline: TimelineEvent[] = [
  {
    id: 'tl_850_announcement',
    time: '8:50 PM',
    label: 'Silas announces that at 9:30 he will play a recording exposing one guest.',
    publicFromStart: true,
  },
  {
    id: 'tl_858_study',
    time: '8:58 PM',
    label: "Evelyn enters Silas's study to retrieve a letter.",
    publicFromStart: false,
    revealedByClueId: 'clue_study_entry',
  },
  {
    id: 'tl_900_camera',
    time: '9:00 PM',
    label: 'One camera feed is deliberately disabled.',
    publicFromStart: false,
    revealedByClueId: 'clue_security_gap',
  },
  {
    id: 'tl_903_908_access',
    time: '9:03–9:08 PM',
    label: "Mara's archive credential enters and exits the Echo Room.",
    publicFromStart: false,
    revealedByClueId: 'clue_access_log',
    range: true,
  },
  {
    id: 'tl_904_909_death',
    time: '9:04–9:09 PM',
    label: "Soren's estimated window for Silas's death.",
    publicFromStart: false,
    revealedByClueId: 'clue_medical_window',
    range: true,
  },
  {
    id: 'tl_917_broadcast',
    time: '9:17 PM',
    label: "Silas's voice plays through the house speakers.",
    publicFromStart: true,
  },
  {
    id: 'tl_924_body',
    time: '9:24 PM',
    label: 'The Echo Room is forced open. Silas is found dead.',
    publicFromStart: true,
  },
];

/**
 * Phase boundaries in seconds from `startedAt` (context D2). BRIEFING precedes `startedAt` and is
 * untimed; REVEAL begins at the accusation (or the deadline) and is client-paced.
 */
export const phases: PhaseDefinition[] = [
  { id: 'BRIEFING', startSeconds: 0, endSeconds: null },
  { id: 'INTERROGATION', startSeconds: 0, endSeconds: TIMING.interrogationEnd },
  {
    id: 'EVIDENCE_REVIEW',
    startSeconds: TIMING.interrogationEnd,
    endSeconds: TIMING.evidenceReviewEnd,
  },
  { id: 'ACCUSATION', startSeconds: TIMING.evidenceReviewEnd, endSeconds: TIMING.accusationEnd },
  { id: 'REVEAL', startSeconds: TIMING.accusationEnd, endSeconds: null },
];
