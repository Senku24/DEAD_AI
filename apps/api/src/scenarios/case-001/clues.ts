import type { ClueDefinition } from '@dead-air/shared';

/**
 * Clue catalogue (PRD §3.7). SERVER ONLY: `significance` and `unlockRules` never reach the client.
 * A clue unlocks when ANY rule matches (see docs/scenario-case-001.md for the route map).
 * Order follows CLUE_IDS.
 */
export const clues: ClueDefinition[] = [
  {
    id: 'clue_917_broadcast',
    title: 'The 9:17 Message',
    description: "Silas's voice came through the mansion speakers at 9:17 PM.",
    significance: 'Establishes the disputed alibi.',
    annotation:
      'Everyone heard it. Everyone treats it as proof he was alive. Nobody has asked how it got there.',
    image: '/assets/evidence/audio-waveform.webp',
    alwaysAvailable: true,
    unlockRules: [],
  },
  {
    id: 'clue_medical_window',
    title: 'The Medical Window',
    description: 'Soren places death between 9:04 and 9:09 PM.',
    sourceCharacterId: 'soren',
    significance: 'Proves the 9:17 message cannot establish that Silas was alive.',
    annotation:
      'If the doctor is right, the voice on the speakers came after the man was already gone.',
    image: '/assets/evidence/medical-paper.webp',
    unlockRules: [
      {
        type: 'topic_match',
        characterId: 'soren',
        triggerIds: ['death_time', 'body_condition', 'medical_state', '917_message'],
      },
      { type: 'presented_clue', characterId: 'soren', requiredClueIds: ['clue_917_broadcast'] },
    ],
  },
  {
    id: 'clue_audio_anomaly',
    title: 'The Double-Click',
    description:
      'The broadcast shares a double-click and background hum with an earlier calibration recording.',
    sourceCharacterId: 'celia',
    significance: 'Proves the 9:17 message was a prerecorded playback.',
    annotation: 'A live voice does not repeat its own room noise. Someone played this back.',
    image: '/assets/evidence/audio-waveform.webp',
    unlockRules: [
      {
        type: 'topic_match',
        characterId: 'celia',
        triggerIds: ['broadcast_audio', 'sound_anomaly', 'recorder', '917_message'],
      },
      { type: 'presented_clue', characterId: 'celia', requiredClueIds: ['clue_917_broadcast'] },
    ],
  },
  {
    id: 'clue_access_log',
    title: 'Archive Access Log',
    description: "Mara's credential entered the Echo Room at 9:03 and exited at 9:08.",
    sourceCharacterId: 'jonah',
    significance: 'Places Mara at the scene inside the death window.',
    annotation: 'Five minutes inside a sealed room. Her account puts her somewhere else entirely.',
    image: '/assets/evidence/access-card.webp',
    unlockRules: [
      {
        type: 'topic_match',
        characterId: 'jonah',
        triggerIds: ['access_log', 'echo_room_access', 'security_records'],
      },
      { type: 'presented_clue', characterId: 'jonah', requiredClueIds: ['clue_medical_window'] },
    ],
  },
  {
    id: 'clue_study_entry',
    title: 'The Study Letter',
    description: "Evelyn entered Silas's study at 8:58 to retrieve a letter.",
    sourceCharacterId: 'evelyn',
    significance: "Explains Evelyn's suspicious movement before the murder.",
    annotation:
      'She took something that mattered to her. Whether it matters to the case is another question.',
    image: '/assets/evidence/casefile-cover.webp',
    unlockRules: [
      { type: 'topic_match', characterId: 'evelyn', triggerIds: ['study', 'letter'] },
      // The "relevant contradiction": the camera gap covers the hour she says she spent in the hall.
      { type: 'presented_clue', characterId: 'evelyn', requiredClueIds: ['clue_security_gap'] },
    ],
  },
  {
    id: 'clue_security_gap',
    title: 'Camera Gap',
    description: 'One camera was intentionally disabled at 9:00.',
    sourceCharacterId: 'jonah',
    significance: 'Explains the missing video; a red herring.',
    annotation: "Storms don't pick a single camera. Someone wanted something kept off the record.",
    image: '/assets/evidence/access-card.webp',
    unlockRules: [{ type: 'topic_match', characterId: 'jonah', triggerIds: ['camera_outage'] }],
  },
  {
    id: 'clue_medical_record',
    title: 'Altered Medical Report',
    description: "Soren falsified a report concerning Silas's condition.",
    sourceCharacterId: 'soren',
    significance: 'Red herring motive for Soren.',
    annotation: 'The doctor has lied on paper before. That gives him a motive, not an opportunity.',
    image: '/assets/evidence/medical-paper.webp',
    unlockRules: [
      { type: 'topic_match', characterId: 'soren', triggerIds: ['medical_records'] },
      { type: 'presented_clue', characterId: 'soren', requiredClueIds: ['clue_medical_window'] },
    ],
  },
  {
    id: 'clue_archive_theft',
    title: 'Missing Master Recordings',
    description: 'Original masters were replaced by restoration copies.',
    sourceCharacterId: 'mara',
    significance: "Establishes Mara's motive; a difficult reveal.",
    annotation:
      'Originals gone, copies on the shelves. Whoever made the swap could not afford Silas speaking at 9:30.',
    image: '/assets/evidence/tape.webp',
    unlockRules: [
      // Difficult reveal: Mara only slips once the access log has placed her at the scene.
      {
        type: 'topic_match',
        characterId: 'mara',
        triggerIds: ['archive_discrepancy', 'missing_masters'],
        requiredClueIds: ['clue_access_log'],
      },
      // Alternate route: Celia's confidential source.
      { type: 'topic_match', characterId: 'celia', triggerIds: ['collection_irregularities'] },
    ],
  },
  {
    id: 'clue_930_revelation',
    title: 'The 9:30 Threat',
    description: 'Silas intended to expose one guest at 9:30 PM.',
    significance: 'Establishes motive pressure on every guest.',
    annotation: 'Five guests, one recording, forty minutes to stop it from playing.',
    image: '/assets/evidence/casefile-cover.webp',
    alwaysAvailable: true,
    unlockRules: [],
  },
];
