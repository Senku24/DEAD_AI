import { CHARACTER_IDS, type CharacterId, type FactDefinition } from '@dead-air/shared';

/**
 * Canonical fact registry for Case 001 (PRD §3.1–§3.6). SERVER ONLY.
 * A fact's `allowedCharacterIds` is exactly the set of characters whose `knownFactIds` include it.
 * Fact texts carry the only timestamps a character may state (the guardrail derives allowed times from them).
 */

const everyone: CharacterId[] = [...CHARACTER_IDS];
const privateTo = (...ids: CharacterId[]): CharacterId[] => [...ids, 'mara'];

export const PUBLIC_FACT_IDS = [
  'fact_storm_isolation',
  'fact_930_announcement',
  'fact_917_broadcast',
  'fact_body_found_924',
  'fact_room_sealed_latch',
  'fact_cameras_storm',
  'fact_mara_archive_claim',
] as const;

export const facts: FactDefinition[] = [
  // Public world context (PRD §5.2 A).
  {
    id: 'fact_storm_isolation',
    text: 'A violent storm has isolated Vesper House. The external line became unreliable at about 8:35 PM.',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },
  {
    id: 'fact_930_announcement',
    text: 'At 8:50 PM, Silas Vane told his five guests that at 9:30 PM he would play a recording that would expose one of them.',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },
  {
    id: 'fact_917_broadcast',
    text: 'At 9:17 PM, Silas\'s voice came through every speaker in the house: "Not yet. I\'m still listening. Leave me alone."',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },
  {
    id: 'fact_body_found_924',
    text: 'At 9:24 PM, Jonah and Evelyn forced open the Echo Room door and found Silas dead inside. The others arrived soon after.',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },
  {
    id: 'fact_room_sealed_latch',
    text: 'When the door was forced, the Echo Room was sealed behind its magnetic latch.',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },
  {
    id: 'fact_cameras_storm',
    text: 'The storm damaged parts of the camera system, so the house footage from the evening is incomplete.',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },
  {
    id: 'fact_mara_archive_claim',
    text: 'Mara Quill says she was in the Archive restoring a damaged tape between 9:00 and 9:20 PM.',
    visibility: 'public',
    allowedCharacterIds: everyone,
  },

  // Evelyn (PRD §3.6 S01 "Knows").
  {
    id: 'fact_will_changed',
    text: "Silas had recently revised his will to remove Evelyn's inheritance.",
    visibility: 'character_private',
    allowedCharacterIds: privateTo('evelyn'),
  },
  {
    id: 'fact_evelyn_study_858',
    text: "At 8:58 PM, Evelyn entered Silas's study and took a private letter written by her late mother.",
    visibility: 'character_private',
    allowedCharacterIds: privateTo('evelyn'),
  },
  {
    id: 'fact_evelyn_saw_mara_corridor',
    text: 'Shortly before 9:10 PM, Evelyn saw Mara near the archive corridor. She cannot confirm the exact time.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('evelyn'),
  },

  // Soren (S02).
  {
    id: 'fact_silas_alive_845',
    text: 'Soren saw Silas alive and conscious at approximately 8:45 PM.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('soren'),
  },
  {
    id: 'fact_death_window_904_909',
    text: "From his examination of the body, Soren places Silas's death between 9:04 and 9:09 PM. The 9:17 message therefore cannot prove Silas was alive.",
    visibility: 'character_private',
    allowedCharacterIds: privateTo('soren'),
  },
  {
    id: 'fact_silas_condition',
    text: 'Silas had a serious medical condition, and Soren concealed how far it had progressed.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('soren'),
  },
  {
    id: 'fact_soren_falsified_report',
    text: "Soren falsified one medical report about Silas's condition to conceal an earlier diagnostic error, and Silas had discovered it.",
    visibility: 'character_private',
    allowedCharacterIds: privateTo('soren'),
  },

  // Jonah (S03).
  {
    id: 'fact_jonah_disabled_camera_900',
    text: 'At 9:00 PM, Jonah deliberately disabled one camera feed.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('jonah'),
  },
  {
    id: 'fact_courier_left_before_830',
    text: 'The disabled camera hid an unauthorised courier who delivered a private package and left before 8:30 PM. The courier was gone before the murder and is unrelated to it.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('jonah'),
  },
  {
    id: 'fact_access_log_903_908',
    text: "The badge access export shows Mara's archive credential entering the Echo Room at 9:03 PM and exiting at 9:08 PM.",
    visibility: 'character_private',
    allowedCharacterIds: privateTo('jonah'),
  },
  {
    id: 'fact_latch_auto_reengages',
    text: "The Echo Room's magnetic latch re-engages automatically whenever the door closes, which is why the room was locked when the body was found.",
    visibility: 'character_private',
    allowedCharacterIds: privateTo('jonah'),
  },

  // Celia (S04).
  {
    id: 'fact_celia_audio_anomaly',
    text: 'The 9:17 message carried a faint double-click and the same low background hum as a calibration recording played earlier in the evening, so it was most likely not live.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('celia'),
  },
  {
    id: 'fact_celia_secret_recording',
    text: 'Celia secretly recorded parts of the evening and has a short snippet of the 9:17 message.',
    visibility: 'character_private',
    allowedCharacterIds: privateTo('celia'),
  },

  // Mara only (S05 and §3.4).
  {
    id: 'fact_silas_entered_echo_902',
    text: 'At 9:02 PM, Silas entered the Echo Room. Mara saw him go in.',
    visibility: 'character_private',
    allowedCharacterIds: ['mara'],
  },
  {
    id: 'fact_mara_scheduled_playback',
    text: 'At 8:42 PM, Mara prepared a scheduled playback on the house audio system, and at 8:56 PM she scheduled the 9:17 message using a sample from an earlier calibration session.',
    visibility: 'character_private',
    allowedCharacterIds: ['mara'],
  },
  {
    id: 'fact_archive_theft',
    text: 'Mara stole original master recordings from the archive and replaced them with forged restoration copies. Silas discovered it and planned to expose her at 9:30 PM.',
    visibility: 'character_private',
    allowedCharacterIds: ['mara'],
  },
  {
    id: 'fact_mara_killed_silas',
    text: 'Mara entered the Echo Room at 9:03 PM with her archive credential, killed Silas during a confrontation, left at 9:08 PM, and returned to the archive to begin restoring a tape as an apparent alibi.',
    visibility: 'character_private',
    allowedCharacterIds: ['mara'],
  },
  {
    id: 'fact_weapon_calibration_weight',
    text: 'The single fatal blow came from the heavy brass calibration weight kept in the Echo Room equipment case.',
    visibility: 'character_private',
    allowedCharacterIds: ['mara'],
  },
];

export const ALL_FACT_IDS = facts.map((f) => f.id);

/** Public facts plus the character's own private facts; every other fact is unknown to them. */
export function knowledgeFor(characterId: CharacterId): {
  knownFactIds: string[];
  unknownFactIds: string[];
} {
  const knownFactIds = facts
    .filter((f) => f.allowedCharacterIds.includes(characterId))
    .map((f) => f.id);
  const unknownFactIds = ALL_FACT_IDS.filter((id) => !knownFactIds.includes(id));
  return { knownFactIds, unknownFactIds };
}
