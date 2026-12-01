import type { ClueId } from '@dead-air/shared';

/** PRD §3.10 "If correct", verbatim, one paragraph per entry. Sent only after accusation/timeout. */
export const revealCorrect: string[] = [
  'You named Mara Quill.',
  'The 9:17 message was not a final conversation. It was a recording—scheduled to keep Silas alive in the minds of everyone in the house.',
  "Soren's medical estimate placed the death before the broadcast. Celia heard the edit. Jonah's access log put Mara inside the Echo Room during the only window that mattered.",
  'Silas had discovered the stolen masters. At 9:30, he was going to expose her. Mara made sure he never got the chance.',
  'The archive kept its recordings. The house kept its secrets.',
  'You found the silence between them.',
  'CASE CLOSED.',
];

/** PRD §3.10 "If incorrect", verbatim, one paragraph per entry. */
export const revealIncorrect: string[] = [
  'Your accusation is recorded.',
  'The storm moved on. The five accounts remained. And the person who killed Silas Vane walked out of Vesper House without being named.',
  'The 9:17 message was never live. Silas was already dead. The archive access record placed Mara Quill in the Echo Room during the medical window.',
  'CASE UNSOLVED.',
];

/** One tasteful contextual nudge (PRD §3.7 Fairness): points at lines of inquiry, names no clue. */
export const nudge =
  'A voice only proves a man is alive if it was live. Ask who examined Silas, who listened closely to the speakers, and who keeps track of the doors.';

/** "Your investigation" recap: one sentence per clue; the report lists only collected clues. */
export const recap: Record<ClueId, string> = {
  clue_917_broadcast:
    'You started from the voice everyone heard at 9:17 and refused to take it at face value.',
  clue_930_revelation: 'You kept in mind that Silas had promised to expose one guest at 9:30.',
  clue_medical_window:
    'Soren gave you a death window of 9:04 to 9:09, before the broadcast ever played.',
  clue_audio_anomaly:
    "Celia's ear for audio exposed a double-click and hum that marked the broadcast as a playback.",
  clue_access_log:
    "Jonah's access export put Mara's credential inside the Echo Room from 9:03 to 9:08.",
  clue_study_entry:
    "You learned why Evelyn was in her father's study at 8:58: a letter, not a murder.",
  clue_security_gap:
    'You found that the dark camera was a deliberate cover-up, unrelated to the killing.',
  clue_medical_record:
    "You uncovered Soren's falsified report: a motive to lie, not proof of murder.",
  clue_archive_theft:
    'You traced the missing master recordings, the motive Silas planned to expose.',
};
