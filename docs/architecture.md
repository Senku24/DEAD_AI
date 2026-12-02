# DEAD AIR architecture

This document describes how the shipped V1 is built. Product intent lives in `DEAD_AIR_PRD.md`; resolved
ambiguities are noted inline. For the spoiler map of the case itself see
[scenario-case-001.md](scenario-case-001.md).

## Services

```text
                    ┌────────────────────────────────────────────────┐
  Browser ─────────>│ apps/web  Next.js 16 (App Router, React 19)    │
  (one origin,      │  UI, Zustand store, audio engine, recorder     │
   first-party      │  next.config rewrite:  /v1/*  ──> API_URL      │
   cookies)         └───────────────────────┬────────────────────────┘
                                            │ HTTP + SSE
                    ┌───────────────────────▼────────────────────────┐
                    │ apps/api  Hono on Bun (single instance)         │
                    │  routes → services → repositories               │
                    │  scenario registry (server-only canon)          │
                    │  EventBus (in-process pub/sub for SSE)          │
                    └──┬───────────────┬───────────────┬─────────────┘
                       │               │               │
              PostgreSQL 16       Redis (optional)   Providers (server-side keys)
              Prisma + pg         rate limits, locks   OpenAI Responses   (dialogue)
              sessions, memory,   TTS cache            OpenAI transcribe  (STT)
              messages, clues                          ElevenLabs         (TTS)
```

| Package | Responsibility |
| ------- | -------------- |
| `packages/shared` | The contract both sides compile against: ids, limits and timing constants, UI copy, Zod schemas for API payloads and SSE events, and the scenario schema. Scenario id schemas (`schemas/ids.ts`) are kept apart from the server-only scenario definition schema so client imports never drag it into the bundle. |
| `apps/web` | Presentation only. Holds no canon: it renders what the API returns, and keeps a Zustand store (`lib/game-store.ts`) mirrored from `GET /state`, SSE events and turn responses. |
| `apps/api` | Everything authoritative: clock, phases, clue rules, character prompts and guardrails, outcome, persistence, provider calls. |
| `prisma/` | Schema and committed migrations. `seed.ts` validates the scenario registry (content is file-based). |
| `scripts/` | `dev.ts`, `cleanup.ts`, `check-client-leaks.ts`, and `assets/` generators. |
| `deploy/` | `api.Dockerfile` and the DigitalOcean App Platform spec. |

API module layout (`apps/api/src`): `routes/` (HTTP only), `services/game|characters|evidence|voice|infra`
(business logic), `repositories/` (Prisma access), `providers/` (OpenAI and ElevenLabs behind interfaces,
plus the demo LLM), `scenarios/` (canon and projections), `middleware/`, `jobs/`.

## Request flows

### Session lifecycle and clock

1. `POST /v1/sessions` (Origin allowlisted, no CSRF cookie yet) rate-limits by hashed client IP (3 per hour,
   counted in PostgreSQL), abandons the caller's previous active session, creates a `BRIEFING` session
   and sets two cookies: `da_session` (`HttpOnly`) and `da_csrf` (readable, for double-submit).
   The token is never in a JSON body.
2. `POST /v1/sessions/:id/start` sets `startedAt = now` and `deadlineAt = startedAt + 405 s`.
3. **Phase is a pure function of `(startedAt, accusedAt, now)`** (`services/game/clock.ts`):
   `INTERROGATION` [0, 300 s), `EVIDENCE_REVIEW` [300, 375 s), `ACCUSATION` [375, 405 s). Reveal is
   client-paced (up to 90 s, skippable). Total at most 570 s.
4. Every authenticated read or write calls `syncPhase()`, which persists the computed phase and, past the
   deadline, transactionally **expires** the session as a loss (`status=EXPIRED`, `isCorrect=false`).
   The SSE loop also calls it every five seconds, so expiry is detected and published even if the player
   sends nothing. The browser clock (`hooks/use-server-clock.ts`) only interpolates from the server's
   `serverNow` offset; it never decides anything.
5. A briefing never started within 15 minutes becomes `ABANDONED` (cleanup).

### Turn pipeline (`POST /v1/sessions/:id/characters/:cid/turns`)

`TurnService.run` (`services/characters/turn-service.ts`):

1. **Gate.** CSRF and session auth; reject empty text; check phase allows a turn (`assertCanAct`).
2. **Serialise and limit.** Per-session lock, then rate limits: at most 3 turns per 10 s, 30 turns per
   session, and 15 voice turns per session. Input is capped at 1,200 characters by the schema.
3. **Validate references.** Presented clue ids must already be discovered in this session.
4. **Load isolated state.** This character's `CharacterMemory` and message history only.
5. **Classify and decide, deterministically.** `topic-classifier` maps the player's text to authored topics.
   `rule-engine` computes which secrets this character may disclose now (`evaluateDisclosures`) and, later,
   which clues unlock (`evaluateUnlocks`). No model participates in either decision.
6. **Build context.** `context-builder` assembles shared public facts, this character's private knowledge,
   this character's memory, and the clues presented *to this character*. Other suspects' knowledge and
   transcripts are never included. `prompt.ts` renders it.
7. **Generate and validate.** `LlmProvider.generateCharacterTurn` returns a structured turn. `guardrail.ts`
   checks schema, length (hard cap 90 words), forbidden confessions, undisclosed secrets, unknown clues and
   times not present in allowed facts. On failure one repair call is made with the machine-readable reasons;
   if that also fails, or the provider errors, the character's authored fallback line is returned
   (`fallback: true`). One timeout-bounded retry only for retryable provider errors.
8. **Persist atomically.** User and character messages, memory update and newly unlocked clues in one
   transaction. Memory is compacted per `memory-service.ts`.
9. **Publish and respond.** New clues are published on the bus (`clue.discovered`) and returned as public
   projections; the response carries `demo: true` in demo mode.

### Voice chain

```text
mic ─ MediaRecorder (≤20 s) ─> POST /voice/transcription ─> STT ─> transcript + signed transcriptToken
                                                                         │ (shown with an Edit control)
POST /turns { text, mode: VOICE, transcriptToken } ──> the same TurnService as text ──> validated dialogue
dialogue ─> POST /voice/speech { turnId } ─> ElevenLabs (character voice) ─> audio/mpeg stream (+ captions)
```

- Audio upload is bounded (2 MB, allowlisted MIME types) and sent to OpenAI file transcription; raw audio is
  never stored.
- The transcript token (HMAC over session id, text and expiry, 120 s TTL) proves a voice turn's text came
  from this server's transcription. A voice turn without a valid token, or with text that differs from what
  was transcribed, is rejected. "Edit" moves the transcript into the text composer and the corrected
  question is sent as an ordinary typed turn.
- `speech` takes a **turn id, not text**: the server looks up the persisted character line and speaks only
  that (at most 900 characters), so the endpoint cannot be used as general TTS. Narration endpoints speak
  fixed server text; the reveal narration is refused before the accusation.
- Voice has its own rate limits, a TTS cache (Redis or memory) and visible fallbacks: permission denied,
  unsupported browser, transcription or TTS failure all degrade to typing or captions
  (`voiceInputBlock`, `VoiceNotice`).

### Evidence and presenting clues

Clues unlock only through `rule-engine` rules on turns (topic match, presented clue, known fact, elapsed
time). "Present to suspect" attaches a clue chip to the next turn (`presentedClueIds`); the clue is recorded
in that character's memory only. `POST …/present-clue` records a presentation without a turn but unlocks
nothing.

### Accusation, reveal, report

`POST /accusation` computes `isCorrect = suspectId === scenario.solution.murdererId`. No model call can
influence it. It returns the reveal copy and a `CaseReport`, and is the first point at which the killer's
identity leaves the server. `POST /complete` is idempotent. Timeout produces the same report with
`isCorrect=false` and no accusation. `GET /transcripts` and `GET /reveal` serve post-game data and refuse
earlier.

### SSE

`GET /v1/sessions/:id/events` is the only push channel. It streams `session.clock` (immediately, then every
5 s), `clue.discovered` and phase events, with `: ping` keep-alives every 15 s. The browser uses
`EventSource` (`hooks/use-session-events.ts`) with back-off reconnects and refreshes `GET /state` on
reconnect or a phase change. Turns remain plain request/response JSON. The bus is in-process: **one API
instance only**. Bun's `idleTimeout` is raised to 255 s and the Next rewrite has a 15-minute proxy timeout
and no compression so streams are not buffered or cut.

## Security boundaries

| Boundary | Enforcement |
| -------- | ----------- |
| Canon never reaches the client | The scenario (solution, private knowledge, secrets, prompts, unlock rules) exists only under `apps/api/src/scenarios`. Clients get `public-projection.ts` shapes. `scripts/check-client-leaks.ts` (`bun run test:release`) builds the web app and fails if the bundle or prerendered HTML contains forbidden tokens or any authored private sentence. `projection.test.ts` and `sessions.int.test.ts` check API responses. |
| Provider keys | Server environment only; no `NEXT_PUBLIC_*`. The browser never calls OpenAI or ElevenLabs. |
| Authentication | Anonymous session token in an `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie; stored only as a keyed hash (`publicTokenHash`). A request's `:sessionId` must equal the cookie's session, so one player cannot read another's. |
| CSRF | Mutating routes require the `x-csrf-token` header to match the `da_csrf` cookie (constant-time compare) **and** an allowlisted `Origin` (or `Referer`). Session creation checks Origin only. CORS allows only `ALLOWED_ORIGINS` with credentials. |
| Authority | Phase, deadline, outcome and clue unlocks are server code. The model only writes dialogue and is validated before anything is stored. |
| Abuse and cost | Body limits (16 KB JSON, 2 MB audio), input cap, per-session and per-window turn limits, voice limits, session-creation limit per hashed IP, per-turn lock, TTS length cap, provider timeouts. `TRUST_PROXY`/`TRUST_PROXY_HOPS` control which `X-Forwarded-For` entry is trusted. |
| Privacy | IPs stored only as keyed hashes. Transcripts are session-scoped and removed after `SESSION_RETENTION_HOURS`. No raw audio is stored. Logs carry request ids and paths, not message text. |
| Errors | One envelope (`contracts/errors.ts`); unknown errors become a generic 500 with the request id and no internals. |

## Data model

Prisma schema in `prisma/schema.prisma` (PostgreSQL):

| Model | Holds |
| ----- | ----- |
| `GameSession` | Token hash, `scenarioId` + `scenarioVersion` (pinned per session), `status`, `phase`, `mode`, clock fields (`startedAt`, `deadlineAt`, `phaseStartedAt`, `phaseEndsAt`), accusation result (`accusedSuspectId`, `isCorrect`, `accusedAt`, `completedAt`), hashed IP. |
| `CharacterMemory` | One row per (session, character): current stance, rolling summary, claims the player has made, presented clue ids and disclosed secret ids. |
| `CharacterMessage` | Transcript lines, keyed by session and character, with role, interaction mode and metadata. |
| `SessionClue` | Clues discovered in this session. |
| `GameEvent` | Append-only audit trail (turn fallbacks, expiry, and similar). |

Everything cascades from `GameSession`, so deleting a session (player-initiated `DELETE`, or cleanup past
retention) removes its memory, messages, clues and events. `CleanupService` also marks stale unstarted
briefings `ABANDONED`.

## Scenario isolation

- **Versioned and immutable.** `dead-air-case-001@1.0.0` is a typed `ScenarioDefinition` validated at boot
  (`validateAllScenarios`) and by `integrity.test.ts`. Each session stores `scenarioVersion`, and
  `getScenario(id, version)` resolves that exact version, so a later edit cannot change a running case.
- **Character isolation.** Each character's prompt is built from public facts plus only the facts in that
  character's `knownFactIds`. Memory and history are queried per (session, character). Presenting a clue to
  one suspect does not tell another.
- **Replay is clean.** A new session creates fresh memory rows; nothing carries over from a previous case.
- **Fact authority.** `facts.ts` declares which characters may know which fact; `integrity.test.ts` asserts
  the registry matches each character's knowledge, that every clue is reachable by at least one route,
  and that secrets cannot be disclosed through impossible gates.

## V1 coverage (PRD §21)

| # | Capability | Implemented in | Verified by |
| - | ---------- | -------------- | ----------- |
| 1 | Landing screen opens and creates an anonymous session | `apps/web/app/page.tsx`, `components/cinematic/LandingScene.tsx`, `apps/api/src/routes/sessions.ts` | `LandingScene.test.tsx`, `routes/sessions.int.test.ts` |
| 2 | Briefing displays and can be read or narrated | `app/case/001/briefing/page.tsx`, `components/cinematic/BriefingTimeline.tsx`, `services/voice/voice-service.ts` (`narrate`) | `briefing/page.test.tsx`, `routes/voice-tts.test.ts` |
| 3 | Investigation begins; server timer is authoritative | `services/game/clock.ts`, `session-service.ts` (`start`, `syncPhase`), `routes/events.ts`, `hooks/use-server-clock.ts`, `components/game/GameTimer.tsx` | `phase.test.ts`, `lib/clock.test.ts`, `routes/events.test.ts` |
| 4 | All five suspects selectable and interrogable in text | `components/suspects/*`, `components/interrogation/*`, `routes/turns.ts`, `services/characters/turn-service.ts` | `routes/turns.int.test.ts`, `MessageComposer.test.tsx`, `play/[sessionId]/page.test.tsx` |
| 5 | Independent memory and character-specific dialogue | `services/characters/{context-builder,memory-service,prompt}.ts`, `repositories/memory-repo.ts`, `scenarios/case-001/characters/*` | `context-builder.test.ts`, `memory-repo.int.test.ts`, `integrity.test.ts` |
| 6 | Suspects stay within authored knowledge and personality | `services/characters/guardrail.ts`, `scenarios/case-001/facts.ts`, repair-then-fallback in `turn-service.ts`, `providers/llm/demo.ts` | `guardrail.test.ts`, `integrity.test.ts`, `openai-responses.test.ts` |
| 7 | Clues unlock by deterministic rules and appear on the evidence board | `services/evidence/{topic-classifier,rule-engine,evidence-service}.ts`, `scenarios/case-001/clues.ts`, `components/evidence/*` | `rule-engine.test.ts`, `integrity.test.ts` (clue routes), `EvidenceBoard.test.tsx` |
| 8 | Evidence presented to a suspect is remembered only by that suspect | `routes/evidence.ts`, `evidence-service.ts` (`presentClue`), `CharacterMemory.presentedClueIds`, `components/evidence/PresentEvidenceButton.tsx` | `routes/turns.int.test.ts`, `memory-repo.int.test.ts`, `context-builder.test.ts` |
| 9 | Voice transcribes, uses the same dialogue service, speaks with the assigned voice | `routes/voice.ts`, `providers/speech-to-text/openai-transcription.ts`, `providers/text-to-speech/elevenlabs.ts`, `services/voice/*`, `hooks/use-voice-turn.ts` | `routes/voice-stt.test.ts`, `routes/voice-tts.test.ts`, `VoiceComposer.test.tsx` |
| 10 | Voice permission/error/fallback handling and visible captions | `hooks/use-recorder.ts`, `lib/voice-availability.ts`, `components/voice/*` (`VoiceNotice`, `TranscriptionPreview`), `components/overlays/ProviderFallbackToast.tsx` | `use-recorder.test.ts`, `use-audio.test.ts`, `PushToTalkButton.test.tsx`, `VoiceComposer.test.tsx` |
| 11 | Accuse early or at the accusation phase | `routes/accusation.ts`, `services/game/accusation-service.ts`, `components/game/AccusationScene.tsx` | `routes/accusation.int.test.ts`, `AccusationScene.test.tsx` |
| 12 | Deterministic outcomes | `services/game/scoring.ts`, `accusation-service.ts` (`isCorrect` is an id comparison) | `scoring.test.ts`, `accusation.int.test.ts` |
| 13 | Reveal and report show the solution only after accusation or timeout | `scoring.ts` (`revealSections`), `AccusationService.getReveal`, `components/cinematic/RevealScene.tsx`, `components/game/CaseReport.tsx` | `accusation.int.test.ts`, `projection.test.ts` |
| 14 | Replay without carried-over memory | `SessionService.create` (abandons previous, new memory rows), `LeaveCaseDialog`, `lib/game-store.ts` | `sessions.int.test.ts`, `game-store.test.ts` |
| 15 | Local setup documented, one command | `README.md`, `scripts/dev.ts`, `docker-compose.yml`, `.env.example` | manual (`bun run dev`) |
| 16 | All screens, assets, sounds, loading/error states, responsive layouts wired in | `apps/web/app`, `components/**`, `public/assets` (manifest in `lib/asset-manifest.ts`), `components/overlays/*` | `asset-manifest.test.ts`, `overlays.test.tsx`, `Dialog.test.tsx`, `SettingsDialog.test.tsx` |
| 17 | Never exposes killer, private prompts, other transcripts, keys or hidden facts before reveal | `scenarios/public-projection.ts`, session-scoped auth, server-only canon, `scripts/check-client-leaks.ts` | `projection.test.ts`, `sessions.int.test.ts` (no-solution assertions), `bun run test:release` |

Verification is Vitest (projects `shared`, `api`, `web`) plus `bun run test:release` for the bundle. Browser
end-to-end tests were not part of V1; the voice chain and the SSE stream against a real browser should be
checked by hand before a release.
