import type { CharacterId, ClueId } from '@dead-air/shared';

const BASE = '/assets';

/** Every image under `public/assets` (PRD §8.5). Checked by `asset-manifest.test.ts`. */
export const IMAGE_ASSETS = {
  brand: {
    mark: `${BASE}/brand/dead-air-mark.svg`,
    wordmark: `${BASE}/brand/dead-air-wordmark.svg`,
    favicon: `${BASE}/brand/favicon.svg`,
    og: `${BASE}/brand/og-dead-air.webp`,
  },
  characters: {
    evelyn: `${BASE}/characters/evelyn.webp`,
    soren: `${BASE}/characters/soren.webp`,
    jonah: `${BASE}/characters/jonah.webp`,
    celia: `${BASE}/characters/celia.webp`,
    mara: `${BASE}/characters/mara.webp`,
  },
  backgrounds: {
    landing: `${BASE}/backgrounds/landing-vesper-house.webp`,
    grandHall: `${BASE}/backgrounds/grand-hall.webp`,
    echoRoom: `${BASE}/backgrounds/echo-room.webp`,
    archive: `${BASE}/backgrounds/archive.webp`,
    study: `${BASE}/backgrounds/study.webp`,
    securityOffice: `${BASE}/backgrounds/security-office.webp`,
    conservatory: `${BASE}/backgrounds/conservatory.webp`,
    accusation: `${BASE}/backgrounds/accusation.webp`,
    reveal: `${BASE}/backgrounds/reveal.webp`,
  },
  evidence: {
    casefileCover: `${BASE}/evidence/casefile-cover.webp`,
    tape: `${BASE}/evidence/tape.webp`,
    accessCard: `${BASE}/evidence/access-card.webp`,
    medicalPaper: `${BASE}/evidence/medical-paper.webp`,
    audioWaveform: `${BASE}/evidence/audio-waveform.webp`,
  },
  textures: {
    filmGrain: `${BASE}/textures/film-grain.webp`,
    archivalPaper: `${BASE}/textures/archival-paper.webp`,
    darkLeather: `${BASE}/textures/dark-leather.webp`,
  },
} as const;

/** Every audio file under `public/assets/audio` (PRD §8.5). Created and verified in Task 22. */
export const AUDIO_ASSETS = {
  ambienceStormLoop: `${BASE}/audio/ambience-storm-loop.ogg`,
  ambienceRoomTone: `${BASE}/audio/ambience-room-tone.ogg`,
  sfxTapeStart: `${BASE}/audio/sfx-tape-start.wav`,
  sfxTapeStop: `${BASE}/audio/sfx-tape-stop.wav`,
  sfxRadioStatic: `${BASE}/audio/sfx-radio-static.wav`,
  sfxMessageChime: `${BASE}/audio/sfx-message-chime.wav`,
  sfxEvidenceAdded: `${BASE}/audio/sfx-evidence-added.wav`,
  sfxSceneTransition: `${BASE}/audio/sfx-scene-transition.wav`,
  sfxWarningTick: `${BASE}/audio/sfx-warning-tick.wav`,
  sfxCaseClosed: `${BASE}/audio/sfx-case-closed.wav`,
  sfxCaseUnsolved: `${BASE}/audio/sfx-case-unsolved.wav`,
} as const;

export const ASSETS = { images: IMAGE_ASSETS, audio: AUDIO_ASSETS } as const;

/** Scene backdrop for each suspect's interrogation. */
export const CHARACTER_BACKGROUND: Record<CharacterId, string> = {
  evelyn: IMAGE_ASSETS.backgrounds.study,
  soren: IMAGE_ASSETS.backgrounds.study,
  jonah: IMAGE_ASSETS.backgrounds.securityOffice,
  celia: IMAGE_ASSETS.backgrounds.conservatory,
  mara: IMAGE_ASSETS.backgrounds.archive,
};

/** Evidence image per clue; mirrors the `image` field of each clue in the scenario (apps/api case-001 clues). */
export const CLUE_IMAGE: Partial<Record<ClueId, string>> = {
  clue_917_broadcast: IMAGE_ASSETS.evidence.audioWaveform,
  clue_medical_window: IMAGE_ASSETS.evidence.medicalPaper,
  clue_audio_anomaly: IMAGE_ASSETS.evidence.audioWaveform,
  clue_access_log: IMAGE_ASSETS.evidence.accessCard,
  clue_study_entry: IMAGE_ASSETS.evidence.casefileCover,
  clue_security_gap: IMAGE_ASSETS.evidence.accessCard,
  clue_medical_record: IMAGE_ASSETS.evidence.medicalPaper,
  clue_archive_theft: IMAGE_ASSETS.evidence.tape,
  clue_930_revelation: IMAGE_ASSETS.evidence.casefileCover,
};
