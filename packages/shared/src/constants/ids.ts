export const CHARACTER_IDS = ['evelyn', 'soren', 'jonah', 'celia', 'mara'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const CLUE_IDS = [
  'clue_917_broadcast',
  'clue_medical_window',
  'clue_audio_anomaly',
  'clue_access_log',
  'clue_study_entry',
  'clue_security_gap',
  'clue_medical_record',
  'clue_archive_theft',
  'clue_930_revelation',
] as const;
export type ClueId = (typeof CLUE_IDS)[number];

export const SUPPORTING_CLUE_IDS = [
  'clue_medical_window',
  'clue_audio_anomaly',
  'clue_access_log',
  'clue_archive_theft',
] as const;
export type SupportingClueId = (typeof SUPPORTING_CLUE_IDS)[number];

export const SCENARIO_ID = 'dead-air-case-001';
export const SCENARIO_VERSION = '1.0.0';

export const GAME_PHASES = [
  'BRIEFING',
  'INTERROGATION',
  'EVIDENCE_REVIEW',
  'ACCUSATION',
  'REVEAL',
  'COMPLETED',
  'EXPIRED',
] as const;
export type GamePhase = (typeof GAME_PHASES)[number];
