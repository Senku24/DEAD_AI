# Case 001 — "The Last Recording": developer spoiler map

> **SPOILERS.** This is the full solution and every unlock gate. It documents server-only content in
> `apps/api/src/scenarios/case-001/`. Do not ship any of it to the web bundle.

Canon source: `DEAD_AIR_PRD.md` §3 (story bible), §4.6 (score), §5.2/§5.6 (context layers), §11.4 (rules).
Integrity tests: `apps/api/src/scenarios/case-001/integrity.test.ts`.

## Solution in one paragraph

Mara Quill (chief archivist) had been stealing original master recordings and shelving forged
restoration copies. Silas discovered it and announced at 8:50 that he would expose a guest at 9:30.
Mara scheduled a prerecorded calibration sample of Silas's voice to play at 9:17, saw him enter the
Echo Room at 9:02, badged in at 9:03, killed him with the brass calibration weight, left at 9:08 (the
magnetic latch re-sealed the door behind her) and went back to the archive to restore a tape as an
alibi. The intended deduction: **medical window (9:04–9:09) + prerecorded broadcast + access log
(9:03–9:08) → Mara**, with the archive theft as optional motive.

## Module layout

| File | Contents |
|---|---|
| `facts.ts` | Fact registry (`facts`), `PUBLIC_FACT_IDS`, `knowledgeFor(characterId)` |
| `characters/*.ts` | One `CharacterDefinition` per suspect: persona, secrets + disclosure gates, intro, fallback lines, voice |
| `clues.ts` | Clue catalogue with unlock rules |
| `topics.ts` | Topic lexicon (regex sources) for the deterministic classifier |
| `timeline.ts` | Public/clue-revealed timeline entries and phase boundaries |
| `reveal.ts` | Reveal paragraphs (PRD §3.10 verbatim), nudge, per-clue recap sentences |
| `demo-lines.ts` | Authored demo-mode lines per character, per topic, plus generic lines |
| `index.ts` | `case001: ScenarioDefinition` |

## Rule semantics (applied by the Task 8 engine)

- A clue unlocks if **any** rule matches. Rules are evaluated only on turns.
- `topic_match` / `question_intent`: same `characterId`, detected topics ∩ `triggerIds` ≠ ∅, and
  `requiredClueIds ⊆` clues already discovered in the session.
- `presented_clue`: same character, `requiredClueIds ⊆` clues presented **to that character**.
- `fact_known`: `requiredFactIds ⊆` the character's facts. `phase_elapsed`: elapsed ≥ `minElapsedSeconds`.
- Secrets use the same rule shapes. `postGameOnly` secrets are never disclosable. `concealByDefault:false`
  secrets are always disclosable.
- The shared `UnlockRuleSchema` enforces the fields each type needs (e.g. `phase_elapsed` needs
  `minElapsedSeconds`, topic types need `characterId` + non-empty `triggerIds`).

## Clue routes

Score denominator = 7 non-always clues (context D8). Supporting clues: medical window, audio anomaly,
access log, archive theft.

| Clue | Source | Routes (any one unlocks) | Role |
|---|---|---|---|
| `clue_917_broadcast` | — | Always available | The disputed alibi |
| `clue_930_revelation` | — | Always available | Motive pressure |
| `clue_medical_window` | Soren | Soren topics `death_time`, `body_condition`, `medical_state`, `917_message` · present `clue_917_broadcast` to Soren | Death precedes 9:17 |
| `clue_audio_anomaly` | Celia | Celia topics `broadcast_audio`, `sound_anomaly`, `recorder`, `917_message` · present `clue_917_broadcast` to Celia | Broadcast was a playback |
| `clue_access_log` | Jonah | Jonah topics `access_log`, `echo_room_access`, `security_records` · present `clue_medical_window` to Jonah | Mara at the scene, 9:03–9:08 |
| `clue_study_entry` | Evelyn | Evelyn topics `study`, `letter` · present `clue_security_gap` to Evelyn (the camera gap contradicts her "Grand Hall" story) | Red herring explained |
| `clue_security_gap` | Jonah | Jonah topic `camera_outage` | Red herring explained |
| `clue_medical_record` | Soren | Soren topic `medical_records` · present `clue_medical_window` to Soren | Red herring motive |
| `clue_archive_theft` | Mara | Mara topics `archive_discrepancy`, `missing_masters` **and** `clue_access_log` already discovered · Celia topic `collection_irregularities` | Mara's motive (optional) |

Fastest fair path: ask Soren when Silas died → present the medical window to Jonah (or ask who went
into the Echo Room) → ask Celia whether the 9:17 message sounded live. Asking a character who lacks a
fact (e.g. Evelyn about the audio) unlocks nothing; they may point at the person who would know.

The nudge (`reveal.ts`) is shown once in the evidence panel after 5:45 elapsed. It names no clue.

## Knowledge (facts each character may assert)

Every character knows the seven public facts: `fact_storm_isolation`, `fact_930_announcement`,
`fact_917_broadcast`, `fact_body_found_924`, `fact_room_sealed_latch`, `fact_cameras_storm`,
`fact_mara_archive_claim`. Mara knows every fact. Everyone else knows only their own list:

| Character | Private facts |
|---|---|
| Evelyn | `fact_will_changed`, `fact_evelyn_study_858`, `fact_evelyn_saw_mara_corridor` |
| Soren | `fact_silas_alive_845`, `fact_death_window_904_909`, `fact_silas_condition`, `fact_soren_falsified_report` |
| Jonah | `fact_jonah_disabled_camera_900`, `fact_courier_left_before_830`, `fact_access_log_903_908`, `fact_latch_auto_reengages` |
| Celia | `fact_celia_audio_anomaly`, `fact_celia_secret_recording` |
| Mara only | `fact_silas_entered_echo_902`, `fact_mara_scheduled_playback`, `fact_archive_theft`, `fact_mara_killed_silas`, `fact_weapon_calibration_weight` |

Fact texts hold the only timestamps a character may say. The guardrail derives each character's allowed
times from them.

## Secret gates

| Secret | Owner | Gate (any one) | Notes |
|---|---|---|---|
| `secret_evelyn_letter_theft` | Evelyn | topics `study`, `letter` · presented `clue_study_entry` · presented `clue_security_gap` | Red herring; covers every `clue_study_entry` route |
| `secret_evelyn_motive_will` | Evelyn | topics `will`, `inheritance` (the `will` topic also covers "the argument") | Motive |
| `secret_evelyn_mara_corridor` | Evelyn | topic `mara_movements` | Saw Mara near the archive corridor shortly before 9:10, time uncertain |
| `secret_soren_death_window` | Soren | same routes as `clue_medical_window` | Keeps dialogue in step with the clue |
| `secret_soren_falsified_report` | Soren | topic `medical_records` · presented `clue_medical_record` · presented `clue_medical_window` | Red herring motive; covers every `clue_medical_record` route |
| `secret_jonah_access_export` | Jonah | same routes as `clue_access_log` | Keeps dialogue in step with the clue |
| `secret_jonah_camera_disabled` | Jonah | topic `camera_outage` · presented `clue_security_gap` | Courier left before 8:30, unrelated |
| `secret_jonah_motive_firing` | Jonah | topic `security_records` · presented `clue_security_gap` | Motive |
| `secret_celia_audio_anomaly` | Celia | same routes as `clue_audio_anomaly` | Keeps dialogue in step with the clue |
| `secret_celia_secret_recording` | Celia | topic `recording` (direct challenge about what she recorded) | Red herring |
| `secret_celia_source_tip` | Celia | topic `collection_irregularities` | `truthType: belief`. Her source's unverified claim; she does **not** know `fact_archive_theft` |
| `secret_celia_motive_exclusive` | Celia | topics `silas_revelation`, `collection_irregularities` | Motive |
| `secret_mara_murder` | Mara | **postGameOnly**, no rules | Never disclosed live |
| `secret_mara_scheduled` | Mara | **postGameOnly**, no rules | Never disclosed live |
| `secret_mara_theft` | Mara | no rules (always concealed) | Covered live only by the catalog slip |
| `secret_mara_professional_conflict` | Mara | `concealByDefault: false` (always disclosable) | Vague tension only |
| `secret_mara_reel_excuse` | Mara | presented `clue_access_log` | "Retrieved a damaged reel" evasion |
| `secret_mara_replay_excuse` | Mara | presented `clue_audio_anomaly` | "System replays stored material" evasion, denies scheduling |
| `secret_mara_catalog_slip` | Mara | topics `archive_discrepancy`, `missing_masters` with `clue_access_log` discovered | Mirrors the hard `clue_archive_theft` route |
| `secret_mara_strained` | Mara | presented both `clue_medical_window` and `clue_access_log` | Evasions become visibly strained; still no admission |

Invariant (tested): for every clue route, the source character's matching secret has an equal-or-looser
gate, so dialogue may always say what an unlocked clue reveals. `restoration` gates nothing; it only
steers Mara's demo lines.

Live play never produces a confession. The guardrail rejects confession phrasing from every character,
Mara's murder and scheduling secrets are post-game only, and non-murderers have no secret that admits
to murder or invents another crime.

## Topics

Patterns are JS regex sources matched case-insensitively on NFKC-normalised, lowercased text, where
"9.17", "nine seventeen" and "917" are already normalised to "9:17". Each topic has at least four
intent-level patterns. The integrity test checks paraphrases such as "when did he die", "time of
death", "how long had he been dead" and "what time did he pass", plus near-miss negatives (e.g. "the
master console", "the source of that sound").

| Character | Topics |
|---|---|
| Soren | `death_time`, `body_condition`, `medical_state`, `medical_records`, `917_message` |
| Celia | `broadcast_audio`, `sound_anomaly`, `recorder`, `recording`, `collection_irregularities` (+ `917_message`, `silas_revelation`) |
| Jonah | `access_log`, `echo_room_access`, `camera_outage`, `security_records` |
| Evelyn | `study`, `letter`, `will`, `inheritance`, `mara_movements` |
| Mara | `archive_discrepancy`, `missing_masters`, `restoration`, `silas_revelation` |

## Timeline

Public from the start: 8:50 announcement, 9:17 broadcast, 9:24 body found. Revealed by clues: 8:58
study (`clue_study_entry`), 9:00 camera (`clue_security_gap`), 9:03–9:08 access range
(`clue_access_log`) and 9:04–9:09 death window range (`clue_medical_window`).

## Authored lines

- **Introductions:** spoken on first select. No timestamps and no private facts.
- **Fallback lines:** in-character deflections used when model output fails validation. They contain
  no digits, no facts and no confessions.
- **Demo lines:** at least three per relevant topic per character, plus a generic set. They state only
  facts that character knows, and reveal a secret only under a topic that opens it without
  prerequisites. Mara's demo lines never mention the theft, the weapon or the scheduling, and use only
  public times.
- **Sample and boundary lines** (PRD §3.6) appear verbatim in each character's `personality` list
  (as `Signature line:` / `Boundary line:`) and in the demo lines.
