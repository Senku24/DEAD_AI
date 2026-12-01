import { describe, expect, it } from 'vitest';
import {
  CHARACTER_IDS,
  CLUE_IDS,
  ScenarioDefinitionSchema,
  TIMING,
  type CharacterId,
  type UnlockRule,
} from '@dead-air/shared';
import { case001 } from './index';
import { demoLines } from './demo-lines';
import { PUBLIC_FACT_IDS } from './facts';

const OPENING_SECTION_11_4_TOPICS: Record<CharacterId, string[]> = {
  soren: ['death_time', 'body_condition', 'medical_records', '917_message'],
  celia: ['broadcast_audio', 'recording', 'sound_anomaly', 'recorder'],
  jonah: ['access_log', 'echo_room_access', 'camera_outage', 'security_records'],
  evelyn: ['study', 'letter', 'will', 'inheritance', 'mara_movements'],
  mara: ['archive_discrepancy', 'restoration', 'missing_masters', 'silas_revelation'],
};
const EXTRA_TOPICS = [
  'medical_state',
  'collection_irregularities',
  'will',
  'inheritance',
  'mara_movements',
];
const MARA_ONLY_FACTS = [
  'fact_mara_killed_silas',
  'fact_mara_scheduled_playback',
  'fact_archive_theft',
  'fact_weapon_calibration_weight',
];
const TIME_RE = /\b\d{1,2}:\d{2}\b/g;
const CONFESSION_RES = [
  /\bI (killed|murdered)\b/i,
  /\bI (scheduled|set up) (the|that) (message|broadcast|recording)\b/i,
];

const factById = new Map(case001.publicFacts.map((f) => [f.id, f]));
const topicIds = new Set(case001.topics.map((t) => t.id));
const clueIds = new Set<string>(CLUE_IDS);
const character = (id: CharacterId) => {
  const c = case001.characters.find((ch) => ch.id === id);
  if (!c) throw new Error(`missing character ${id}`);
  return c;
};
const clue = (id: string) => {
  const c = case001.clues.find((cl) => cl.id === id);
  if (!c) throw new Error(`missing clue ${id}`);
  return c;
};
const allRules = (): UnlockRule[] => [
  ...case001.clues.flatMap((c) => c.unlockRules),
  ...case001.characters.flatMap((c) => c.secrets.flatMap((s) => s.disclosureRules)),
];
const timesIn = (text: string) => text.match(TIME_RE) ?? [];
const knownTimes = (id: CharacterId) =>
  new Set(character(id).knownFactIds.flatMap((f) => timesIn(factById.get(f)?.text ?? '')));
const publicTimes = new Set(PUBLIC_FACT_IDS.flatMap((f) => timesIn(factById.get(f)?.text ?? '')));

/** Minimal stand-in for the Task 8 classifier: text is assumed already normalised. */
const topicsFor = (text: string) =>
  case001.topics
    .filter((t) => t.patterns.some((p) => new RegExp(p, 'i').test(text)))
    .map((t) => t.id);
/** Clues a character would unlock for this text, with nothing discovered or presented. */
const unlocksFor = (characterId: CharacterId, text: string, discovered: string[] = []) => {
  const topics = topicsFor(text);
  return case001.clues
    .filter((c) =>
      c.unlockRules.some(
        (r) =>
          (r.type === 'topic_match' || r.type === 'question_intent') &&
          r.characterId === characterId &&
          (r.triggerIds ?? []).some((t) => topics.includes(t)) &&
          (r.requiredClueIds ?? []).every((id) => discovered.includes(id)),
      ),
    )
    .map((c) => c.id);
};

describe('case 001 structure', () => {
  it('parses with the scenario schema', () => {
    const result = ScenarioDefinitionSchema.safeParse(case001);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('has exactly the canonical clue and character ids, and mara is the murderer', () => {
    expect(case001.clues.map((c) => c.id)).toEqual([...CLUE_IDS]);
    expect(case001.characters.map((c) => c.id)).toEqual([...CHARACTER_IDS]);
    expect(case001.solution.murdererId).toBe('mara');
    expect(case001.durationSeconds).toBe(570);
  });

  it('has unique fact, topic, secret and timeline ids', () => {
    const unique = (xs: string[]) => expect(new Set(xs).size).toBe(xs.length);
    unique(case001.publicFacts.map((f) => f.id));
    unique(case001.topics.map((t) => t.id));
    unique(case001.characters.flatMap((c) => c.secrets.map((s) => s.id)));
    unique(case001.timeline.map((t) => t.id));
  });

  it('authors phases from the shared timing constants', () => {
    const phase = (id: string) => case001.phases.find((p) => p.id === id);
    expect(phase('INTERROGATION')).toEqual({
      id: 'INTERROGATION',
      startSeconds: 0,
      endSeconds: TIMING.interrogationEnd,
    });
    expect(phase('EVIDENCE_REVIEW')).toEqual({
      id: 'EVIDENCE_REVIEW',
      startSeconds: TIMING.interrogationEnd,
      endSeconds: TIMING.evidenceReviewEnd,
    });
    expect(phase('ACCUSATION')).toEqual({
      id: 'ACCUSATION',
      startSeconds: TIMING.evidenceReviewEnd,
      endSeconds: TIMING.accusationEnd,
    });
  });
});

describe('case 001 references', () => {
  it('every knownFactId / unknownFactId / requiredFactId references an existing fact', () => {
    const ids = [
      ...case001.characters.flatMap((c) => [...c.knownFactIds, ...c.unknownFactIds]),
      ...allRules().flatMap((r) => r.requiredFactIds ?? []),
    ];
    for (const id of ids) expect(factById.has(id), id).toBe(true);
  });

  it('every requiredClueId and triggerId references an existing clue or topic', () => {
    for (const r of allRules()) {
      for (const id of r.requiredClueIds ?? []) expect(clueIds.has(id), id).toBe(true);
      for (const id of r.triggerIds ?? []) expect(topicIds.has(id), id).toBe(true);
    }
  });

  it('timeline clue references and recap keys are valid clues', () => {
    for (const t of case001.timeline)
      if (t.revealedByClueId) expect(clueIds.has(t.revealedByClueId)).toBe(true);
    expect(Object.keys(case001.recap).sort()).toEqual([...CLUE_IDS].sort());
  });

  it('fact allowedCharacterIds agree with who knows each fact', () => {
    for (const f of case001.publicFacts) {
      const knowers = case001.characters
        .filter((c) => c.knownFactIds.includes(f.id))
        .map((c) => c.id);
      expect(knowers.sort(), f.id).toEqual([...f.allowedCharacterIds].sort());
      if (f.visibility === 'public') expect(knowers.length, f.id).toBe(CHARACTER_IDS.length);
    }
  });
});

describe('case 001 knowledge', () => {
  it('mara knows every fact; known and unknown facts partition the registry for everyone', () => {
    expect([...character('mara').knownFactIds].sort()).toEqual([...factById.keys()].sort());
    for (const c of case001.characters) {
      const all = [...c.knownFactIds, ...c.unknownFactIds];
      expect(new Set(all).size, c.id).toBe(all.length);
      expect(all.sort(), c.id).toEqual([...factById.keys()].sort());
    }
  });

  it('every character knows all public facts', () => {
    for (const c of case001.characters)
      for (const id of PUBLIC_FACT_IDS) expect(c.knownFactIds, `${c.id}:${id}`).toContain(id);
  });

  it('no one but mara knows the murder, scheduling, theft or weapon', () => {
    for (const c of case001.characters.filter((ch) => ch.id !== 'mara'))
      for (const id of MARA_ONLY_FACTS) expect(c.knownFactIds, `${c.id}:${id}`).not.toContain(id);
  });

  it.each([
    ['evelyn', ['fact_will_changed', 'fact_evelyn_study_858', 'fact_evelyn_saw_mara_corridor']],
    [
      'soren',
      [
        'fact_silas_alive_845',
        'fact_death_window_904_909',
        'fact_silas_condition',
        'fact_soren_falsified_report',
      ],
    ],
    [
      'jonah',
      [
        'fact_jonah_disabled_camera_900',
        'fact_courier_left_before_830',
        'fact_access_log_903_908',
        'fact_latch_auto_reengages',
      ],
    ],
    ['celia', ['fact_celia_audio_anomaly', 'fact_celia_secret_recording']],
  ] as const)('%s knows exactly the public facts plus their own list', (id, own) => {
    expect([...character(id).knownFactIds].sort()).toEqual([...PUBLIC_FACT_IDS, ...own].sort());
  });
});

describe('case 001 clue routes', () => {
  it('always-available clues have no rules; every other clue has at least one', () => {
    for (const c of case001.clues) {
      if (c.alwaysAvailable) expect(c.unlockRules, c.id).toEqual([]);
      else expect(c.unlockRules.length, c.id).toBeGreaterThan(0);
    }
    expect(case001.clues.filter((c) => c.alwaysAvailable).map((c) => c.id)).toEqual([
      'clue_917_broadcast',
      'clue_930_revelation',
    ]);
  });

  it('clue_medical_window has a Soren topic route and a presented 9:17 route', () => {
    const rules = clue('clue_medical_window').unlockRules;
    expect(rules.some((r) => r.type === 'topic_match' && r.characterId === 'soren')).toBe(true);
    expect(
      rules.some(
        (r) =>
          r.type === 'presented_clue' &&
          r.characterId === 'soren' &&
          r.requiredClueIds?.includes('clue_917_broadcast'),
      ),
    ).toBe(true);
  });

  it('clue_access_log has a presented medical-window route to Jonah', () => {
    expect(
      clue('clue_access_log').unlockRules.some(
        (r) =>
          r.type === 'presented_clue' &&
          r.characterId === 'jonah' &&
          r.requiredClueIds?.includes('clue_medical_window'),
      ),
    ).toBe(true);
  });

  it('every clue rule targets the clue source or a documented alternate route', () => {
    for (const c of case001.clues) {
      for (const r of c.unlockRules) {
        const alternate = c.id === 'clue_archive_theft' && r.characterId === 'celia';
        expect(r.characterId === c.sourceCharacterId || alternate, `${c.id}:${r.characterId}`).toBe(
          true,
        );
      }
    }
  });

  it('every topic has at least 4 compilable patterns and is used by a rule or demo lines', () => {
    // Some §11.4 topics (e.g. Mara's `restoration`) only steer demo/dialogue and gate nothing.
    const used = new Set([
      ...allRules().flatMap((r) => r.triggerIds ?? []),
      ...CHARACTER_IDS.flatMap((id) => Object.keys(demoLines[id].topics)),
    ]);
    for (const t of case001.topics) {
      expect(t.patterns.length, t.id).toBeGreaterThanOrEqual(4);
      for (const p of t.patterns) expect(() => new RegExp(p, 'i'), p).not.toThrow();
      expect(used.has(t.id), t.id).toBe(true);
    }
    const expected = new Set([
      ...Object.values(OPENING_SECTION_11_4_TOPICS).flat(),
      ...EXTRA_TOPICS,
    ]);
    expect([...topicIds].sort()).toEqual([...expected].sort());
  });

  it.each([
    ['soren', 'when did he die?', 'clue_medical_window'],
    ['soren', 'what time of death are we looking at', 'clue_medical_window'],
    ['soren', 'describe the body', 'clue_medical_window'],
    ['soren', 'how long had he been dead when you got to him?', 'clue_medical_window'],
    ['soren', 'what time did he pass?', 'clue_medical_window'],
    ['soren', 'was silas ill?', 'clue_medical_window'],
    ['soren', 'why does the 9:17 message matter?', 'clue_medical_window'],
    ['soren', 'did you examine him?', 'clue_medical_window'],
    ['soren', 'can i see his medical records?', 'clue_medical_record'],
    ['soren', 'did you alter a report?', 'clue_medical_record'],
    ['celia', 'did the 9:17 message sound live to you?', 'clue_audio_anomaly'],
    ['celia', 'was that broadcast really live?', 'clue_audio_anomaly'],
    ['celia', 'anything odd about the audio?', 'clue_audio_anomaly'],
    ['celia', "what's on your recorder?", 'clue_audio_anomaly'],
    ['celia', 'did you hear a click or a hum?', 'clue_audio_anomaly'],
    ['celia', 'any irregularities in the collection?', 'clue_archive_theft'],
    ['celia', 'what did your source tell you about the archive?', 'clue_archive_theft'],
    ['jonah', 'who went into the echo room?', 'clue_access_log'],
    ['jonah', 'who else had access to the listening room?', 'clue_access_log'],
    ['jonah', 'did anyone go in there?', 'clue_access_log'],
    ['jonah', 'can i see the badge records?', 'clue_access_log'],
    ['jonah', 'what do the door logs show?', 'clue_access_log'],
    ['jonah', 'why did the cameras fail?', 'clue_security_gap'],
    ['jonah', 'is there any footage from the security feed?', 'clue_security_gap'],
    ['evelyn', 'why were you in the study?', 'clue_study_entry'],
    ['evelyn', 'what was in the letter?', 'clue_study_entry'],
    ['evelyn', 'what did you take from his desk?', 'clue_study_entry'],
  ] as const)('%s + %j unlocks %s', (characterId, text, clueId) => {
    expect(unlocksFor(characterId, text)).toContain(clueId);
  });

  it('mara only gives up the archive theft once placed at the scene', () => {
    expect(unlocksFor('mara', 'are any master recordings missing?')).not.toContain(
      'clue_archive_theft',
    );
    expect(unlocksFor('mara', 'are any master recordings missing?', ['clue_access_log'])).toContain(
      'clue_archive_theft',
    );
    expect(
      unlocksFor('mara', 'explain the discrepancy in the archive catalogue', ['clue_access_log']),
    ).toContain('clue_archive_theft');
  });

  it.each([
    ['jonah', 'when did he die?'],
    ['evelyn', 'describe the body'],
    ['soren', 'who went into the echo room?'],
    ['mara', 'did the 9:17 message sound live to you?'],
    ['soren', 'nobody seems to agree on anything'],
    ['celia', 'hello, how are you this evening?'],
    ['jonah', 'what is the master console for?'],
  ] as const)('%s + %j unlocks nothing', (characterId, text) => {
    expect(unlocksFor(characterId, text)).toEqual([]);
  });

  it.each([
    'where was the source of that sound?',
    'was his voice genuine?',
    'did anything strange happen near the archive?',
  ])('celia + %j does not leak the archive theft', (text) => {
    expect(unlocksFor('celia', text)).not.toContain('clue_archive_theft');
  });

  it.each([
    ['evelyn', 'why were you in the conservatory?', 'clue_study_entry'],
    ['evelyn', 'what were you doing in the grand hall?', 'clue_study_entry'],
    ['evelyn', 'how did you get along with your mother?', 'clue_study_entry'],
    ['evelyn', 'tell me about the documents you brought', 'clue_study_entry'],
    ['celia', "what's your lead on this?", 'clue_archive_theft'],
    ['celia', "doesn't it seem odd that you came tonight?", 'clue_audio_anomaly'],
    ['celia', 'what did you hear about his plan?', 'clue_audio_anomaly'],
    ['jonah', 'did anyone go inside the conservatory?', 'clue_access_log'],
    ['jonah', 'who was in the room with you?', 'clue_access_log'],
    ['soren', 'what did you see in the hall?', 'clue_medical_window'],
    ['soren', 'did you check on him earlier?', 'clue_medical_window'],
  ] as const)('%s + %j does not unlock %s', (characterId, text, clueId) => {
    expect(unlocksFor(characterId, text)).not.toContain(clueId);
  });

  it.each([
    ['will', 'he called three nights in a row'],
    ['inheritance', 'the storm cost me money'],
    ['inheritance', 'this estate is cold'],
  ])('%s topic ignores %j', (topic, text) => {
    expect(topicsFor(text)).not.toContain(topic);
  });
});

describe('case 001 secrets', () => {
  it('only mara holds postGameOnly secrets, and her murder and scheduling secrets are post-game only', () => {
    for (const c of case001.characters)
      for (const s of c.secrets) if (s.postGameOnly) expect(c.id, s.id).toBe('mara');
    const mara = character('mara');
    for (const id of ['secret_mara_murder', 'secret_mara_scheduled']) {
      const s = mara.secrets.find((x) => x.id === id);
      expect(s?.postGameOnly, id).toBe(true);
      expect(s?.disclosureRules, id).toEqual([]);
    }
  });

  it.each([
    ['mara', 'secret_mara_reel_excuse', ['clue_access_log']],
    ['mara', 'secret_mara_replay_excuse', ['clue_audio_anomaly']],
    ['evelyn', 'secret_evelyn_letter_theft', ['clue_study_entry']],
    ['soren', 'secret_soren_falsified_report', ['clue_medical_record']],
    ['jonah', 'secret_jonah_camera_disabled', ['clue_security_gap']],
  ] as const)('%s %s is disclosable when presented %j', (characterId, secretId, clues) => {
    const s = character(characterId).secrets.find((x) => x.id === secretId);
    expect(s, secretId).toBeDefined();
    expect(s?.postGameOnly ?? false).toBe(false);
    expect(
      s?.disclosureRules.some(
        (r) =>
          r.type === 'presented_clue' &&
          r.characterId === characterId &&
          clues.every((id) => r.requiredClueIds?.includes(id)),
      ),
    ).toBe(true);
  });

  it('every clue route is matched by an equal-or-looser gate on the source secret', () => {
    // Dialogue must be allowed to say what the clue reveals whenever the clue unlocks.
    const routeSecret: Record<string, Partial<Record<CharacterId, string>>> = {
      clue_medical_window: { soren: 'secret_soren_death_window' },
      clue_medical_record: { soren: 'secret_soren_falsified_report' },
      clue_audio_anomaly: { celia: 'secret_celia_audio_anomaly' },
      clue_access_log: { jonah: 'secret_jonah_access_export' },
      clue_security_gap: { jonah: 'secret_jonah_camera_disabled' },
      clue_study_entry: { evelyn: 'secret_evelyn_letter_theft' },
      clue_archive_theft: { mara: 'secret_mara_catalog_slip', celia: 'secret_celia_source_tip' },
    };
    const isTopic = (t: UnlockRule['type']) => t === 'topic_match' || t === 'question_intent';
    const subset = (a: string[] = [], b: string[] = []) => a.every((x) => b.includes(x));
    for (const c of case001.clues.filter((cl) => !cl.alwaysAvailable)) {
      for (const r of c.unlockRules) {
        const owner = r.characterId;
        if (!owner) throw new Error(`${c.id} rule without characterId`);
        const secretId = routeSecret[c.id]?.[owner];
        expect(secretId, `${c.id}:${owner}`).toBeDefined();
        const secret = character(owner).secrets.find((x) => x.id === secretId);
        const covered = secret?.disclosureRules.some(
          (g) =>
            g.characterId === owner &&
            (g.type === r.type || (isTopic(g.type) && isTopic(r.type))) &&
            subset(r.triggerIds, g.triggerIds) &&
            subset(g.requiredClueIds, r.requiredClueIds),
        );
        expect(covered, `${c.id} ${r.type} ${JSON.stringify(r)} vs ${secretId}`).toBe(true);
      }
    }
  });

  it('disclosure rules only reference their own character', () => {
    for (const c of case001.characters)
      for (const s of c.secrets)
        for (const r of s.disclosureRules)
          if (r.characterId) expect(r.characterId, s.id).toBe(c.id);
  });

  it('evelyn reveals her will motive when asked about the will', () => {
    const s = character('evelyn').secrets.find((x) => x.id === 'secret_evelyn_motive_will');
    const topics = topicsFor('what happened with the will');
    expect(
      s?.disclosureRules.some((r) => (r.triggerIds ?? []).some((t) => topics.includes(t))),
    ).toBe(true);
  });
});

describe('case 001 authored lines', () => {
  it('fallback lines carry no digits or times and never confess', () => {
    for (const c of case001.characters) {
      expect(c.fallbackLines.length).toBeGreaterThanOrEqual(3);
      for (const line of c.fallbackLines) {
        expect(line, `${c.id}: ${line}`).not.toMatch(/\d/);
        for (const re of CONFESSION_RES) expect(line).not.toMatch(re);
      }
    }
  });

  it('each character has portrait, location and introduction; voice uses the env var name', () => {
    for (const c of case001.characters) {
      expect(c.portrait).toBe(`/assets/characters/${c.id}.webp`);
      expect(c.voice.providerVoice).toBe(`ELEVENLABS_VOICE_ID_${c.id.toUpperCase()}`);
      expect(c.introduction.length).toBeGreaterThan(20);
      expect(c.promptVersion).toBe('case-001-v1');
      expect(timesIn(c.introduction)).toEqual([]);
    }
  });

  it('demo lines cover every relevant topic per character with at least 3 lines, plus a generic set', () => {
    for (const id of CHARACTER_IDS) {
      const ruleTopics = [
        ...case001.clues.flatMap((c) =>
          c.unlockRules.filter((r) => r.characterId === id).flatMap((r) => r.triggerIds ?? []),
        ),
        ...character(id).secrets.flatMap((s) =>
          s.disclosureRules.flatMap((r) => r.triggerIds ?? []),
        ),
      ];
      const relevant = new Set([...OPENING_SECTION_11_4_TOPICS[id], ...ruleTopics]);
      const set = demoLines[id];
      expect(set.generic.length, id).toBeGreaterThanOrEqual(3);
      for (const t of relevant)
        expect(set.topics[t]?.length ?? 0, `${id}:${t}`).toBeGreaterThanOrEqual(3);
      for (const t of Object.keys(set.topics)) expect(topicIds.has(t), `${id}:${t}`).toBe(true);
    }
  });

  it("demo lines stay within each character's known times, word cap and never confess", () => {
    for (const id of CHARACTER_IDS) {
      const allowed = id === 'mara' ? new Set([...publicTimes, '9:00', '9:20']) : knownTimes(id);
      const lines = [
        ...demoLines[id].generic,
        ...Object.values(demoLines[id].topics).flatMap((l) => l ?? []),
      ];
      for (const line of lines) {
        for (const t of timesIn(line)) expect(allowed.has(t), `${id}: ${t} in ${line}`).toBe(true);
        expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(90);
        for (const re of CONFESSION_RES) expect(line, line).not.toMatch(re);
      }
    }
  });

  it('mara demo lines never mention the theft, the weapon or scheduling the broadcast', () => {
    const lines = [
      ...demoLines.mara.generic,
      ...Object.values(demoLines.mara.topics).flatMap((l) => l ?? []),
    ].join('\n');
    expect(lines).not.toMatch(/\b(stole|stolen|forged|calibration weight|scheduled)\b/i);
  });

  it('reveal paragraphs match PRD §3.10 boundaries', () => {
    expect(case001.solution.revealCorrect[0]).toBe('You named Mara Quill.');
    expect(case001.solution.revealCorrect.at(-1)).toBe('CASE CLOSED.');
    expect(case001.solution.revealCorrect).toHaveLength(7);
    expect(case001.solution.revealIncorrect).toEqual([
      'Your accusation is recorded.',
      'The storm moved on. The five accounts remained. And the person who killed Silas Vane walked out of Vesper House without being named.',
      'The 9:17 message was never live. Silas was already dead. The archive access record placed Mara Quill in the Echo Room during the medical window.',
      'CASE UNSOLVED.',
    ]);
  });

  it('nudge names no clue; timeline public entries are 8:50, 9:17 and 9:24', () => {
    for (const c of case001.clues) expect(case001.nudge).not.toContain(c.title);
    expect(case001.timeline.filter((t) => t.publicFromStart).map((t) => t.time)).toEqual([
      '8:50 PM',
      '9:17 PM',
      '9:24 PM',
    ]);
    for (const t of case001.timeline.filter((e) => !e.publicFromStart))
      expect(t.revealedByClueId, t.id).toBeDefined();
  });
});
