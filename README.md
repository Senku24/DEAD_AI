# DEAD AIR

A voice-driven AI murder mystery. You are Detective Rowan Vale, trapped at Vesper House during a storm
with five suspects, each played by an isolated AI character runtime. You have about nine minutes to
interrogate them (by typing or by speaking), collect evidence, and name the killer.

Case 001, "The Last Recording", ships with the game. Everything runs from this one repository:

| Part | Path | Runs on |
| ---- | ---- | ------- |
| Web app (Next.js 16, App Router) | `apps/web` | Vercel, local `next dev` on `:3000` |
| API (Hono on Bun) | `apps/api` | DigitalOcean App Platform (Docker), local on `:3001` |
| Shared contracts and scenario schema | `packages/shared` | imported by both |
| Database schema, migrations | `prisma/` | PostgreSQL 16 |

How the pieces fit together, and the security model, is in [docs/architecture.md](docs/architecture.md).

## About

DEAD AIR is a short, replayable detective game where every suspect is a separate AI character. You
question them in a noir interrogation room, by typing or by holding a push-to-talk button, while a
server-owned clock counts down. Lies, alibis and slips are yours to catch; the clues they unlock and the
final verdict are decided by deterministic server rules, never by the model.

### Features

- **Five AI suspects, one killer.** Each character runs in its own isolated runtime with its own memory,
  secrets and guardrails, and replies are validated against a schema before you see them.
- **Type or talk.** Push-to-talk voice input (transcribed server-side) and spoken, captioned replies with
  a distinct voice per suspect. Everything degrades to text when a microphone or voice provider is missing.
- **A real clock.** About nine minutes split into interrogation, evidence review and accusation phases,
  streamed live to the browser over SSE.
- **Evidence board and case file.** Collect clues, present evidence to suspects, keep detective notes and
  build a working theory before you accuse.
- **Cinematic presentation.** Landing scene, case briefing, film grain, ambient audio and a narrated reveal
  of what really happened.
- **Plays with no API keys.** Demo mode swaps the AI for authored scripted lines (clearly badged) so the
  whole case can be played locally for free.
- **Built to be safe in public.** First-party session cookies, CSRF checks, IP rate limits, and a release
  check that fails the build if any spoiler or secret leaks into the client bundle.

### Screenshots

Captured from a local run in demo mode (scripted suspects, no API keys).

![Landing page: DEAD AIR title over Vesper House in a storm](docs/screenshots/landing.webp)

| | |
| --- | --- |
| ![How to play dialog](docs/screenshots/how-to-play.webp) | ![Case briefing with the timeline of the night](docs/screenshots/briefing.webp) |
| **How to play.** The rules in six short steps. | **Briefing.** The setup, narrated or read, with the night's timeline. |
| ![Interrogation room with the five suspects and case evidence](docs/screenshots/play-overview.webp) | ![Interrogating Evelyn Vane](docs/screenshots/interrogation.webp) |
| **The investigation.** Suspects on the left, the live clock on top, evidence on the right. | **Interrogation.** Question a suspect by typing or by voice. |
| ![Examining a piece of evidence](docs/screenshots/evidence-detail.webp) | ![Timeline tab of the case file](docs/screenshots/timeline.webp) |
| **Evidence.** Examine clues, pin them to your theory or present them to a suspect. | **Timeline.** What happened that night, as far as you know so far. |
| ![Settings dialog with audio, narration and display options](docs/screenshots/settings.webp) | ![Accusation screen: Who killed Silas Vane?](docs/screenshots/accusation.webp) |
| **Settings.** Volume per channel, narration, reduced motion and text size. | **Accusation.** One chance to name the killer. |

### Tech stack

| Area | Tools |
| ---- | ----- |
| Web | Next.js 16 (App Router), React 19, Tailwind CSS 4, Zustand, Motion |
| API | Bun, Hono, Zod, Pino |
| Data | PostgreSQL 16 with Prisma 7, Redis (optional) |
| AI and voice | OpenAI Responses API with Structured Outputs (dialogue), OpenAI transcription (speech to text), ElevenLabs (text to speech) |
| Quality | TypeScript, Vitest, Testing Library, ESLint, Prettier |
| Deploy | Vercel (web), DigitalOcean App Platform with Docker (API) |

### Quick start

```bash
bun install
cp .env.example .env    # leave OPENAI_API_KEY empty to play in demo mode
bun run dev             # Postgres + Redis via Docker, migrations, API on :3001, web on :3000
```

Then open <http://localhost:3000>. The sections below cover every setting in detail.

## Prerequisites

- [Bun](https://bun.sh) 1.3 or newer. Bun is the package manager, script runner and API runtime.
- Docker (Docker Desktop or Engine with the Compose plugin) for local Postgres and Redis.
- Node 22 is only needed if your editor tooling wants it; every command below runs on Bun.

Needed only to regenerate bundled assets, never to run or deploy the game:

- `oggenc` from vorbis-tools (`brew install vorbis-tools`) and `ffmpeg` for `scripts/assets/gen-audio.ts`.
- An `OPENAI_API_KEY` for `scripts/assets/gen-images.ts`.

## Install

```bash
bun install
```

This also runs `prisma generate` (root `postinstall`), which writes the Prisma client to
`apps/api/generated`.

## Environment

```bash
cp .env.example .env
```

`.env` is gitignored. The API loads it from the repo root; Prisma and the scripts do too. Nothing in
`.env` is ever exposed to the browser (there are no `NEXT_PUBLIC_*` variables).

The API validates its environment at startup and exits with a clear message on a bad value. In
production (`NODE_ENV=production`) the two secrets must be at least 32 characters.

### Runtime

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `NODE_ENV` | `development` | `production` enables `Secure` cookies and the 32-character secret check. |
| `PORT` | `3001` | API listen port. |
| `WEB_URL` | `http://localhost:3000` | Origin of the web app. |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated CORS and CSRF Origin allowlist. Must contain the exact web origin (scheme, host, port, no trailing slash). |
| `API_URL` | `http://localhost:3001` | Where the **web app** proxies `/v1/*`. Read by `apps/web/next.config.ts`, so it must be set **when the web app is built** (the rewrite is baked in), not just at runtime. |
| `SITE_URL` | `http://localhost:3000` | Public origin of the web app, used for canonical and Open Graph URLs (`metadataBase`). Set it where the web app is built. |
| `TRUST_PROXY` | `false` | Set `true` only behind a trusted reverse proxy. When true the client IP comes from `X-Forwarded-For`; when false that header is ignored (it is client-controlled). |
| `TRUST_PROXY_HOPS` | `1` | Number of trusted proxies that append to `X-Forwarded-For`. The client IP is the entry that many positions from the right. Wrong values let clients spoof their IP and dodge rate limits, or collapse all users onto the proxy IP. |
| `LOG_LEVEL` | `info` | `fatal` to `trace`, or `silent`. |
| `SENTRY_DSN` | empty | Optional. |

### Data

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `DATABASE_URL` | none (required) | PostgreSQL connection string. Managed providers usually need `?sslmode=require`. |
| `REDIS_URL` | empty | Optional. Backs rate limits, turn locks and the TTS cache. Empty means a per-process in-memory store. |
| `SESSION_TOKEN_SECRET` | none (required) | Key for hashing session tokens and client IPs. |
| `COOKIE_SECRET` | none (required) | Cookie signing secret. |
| `SESSION_RETENTION_HOURS` | `24` | Sessions, transcripts and memory older than this are deleted by the cleanup job. |

Generate secrets with `openssl rand -base64 48`.

### AI and voice providers

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `AI_PROVIDER` | `openai` | Text provider. Only `openai` exists in V1. |
| `OPENAI_API_KEY` | empty | Empty switches the whole game to [demo mode](#demo-mode). |
| `OPENAI_TEXT_MODEL` | `gpt-6-luna` in `.env.example` | Character dialogue model (Responses API with Structured Outputs). Empty also means demo mode. |
| `OPENAI_REASONING_EFFORT` | `none` | `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`. Empty omits the parameter (required for non-reasoning models). |
| `OPENAI_TEXT_TIMEOUT_MS` | `16000` | Per-attempt timeout. One retry, only for retryable errors. |
| `STT_PROVIDER` | `openai` | Speech-to-text provider. |
| `OPENAI_TRANSCRIPTION_MODEL` | `gpt-transcribe` | File-upload transcription model. |
| `OPENAI_TRANSCRIPTION_TIMEOUT_MS` | `15000` | Transcription timeout. |
| `TTS_PROVIDER` | `elevenlabs` | Text-to-speech provider. |
| `ELEVENLABS_API_KEY` | empty | Empty disables spoken replies. |
| `ELEVENLABS_TTS_MODEL` | `eleven_v4` | ElevenLabs model. If your account does not expose it, set `eleven_multilingual_v2`. |
| `ELEVENLABS_TIMEOUT_MS` | `15000` | TTS timeout. |
| `ELEVENLABS_VOICE_ID_EVELYN`, `_SOREN`, `_JONAH`, `_CELIA`, `_MARA` | empty | One voice per suspect. |
| `ELEVENLABS_VOICE_ID_NARRATOR` | empty | Voice for the fixed opening and reveal narration. |
| `VOICE_MAX_SECONDS` | `20` | Longest push-to-talk utterance. |
| `VOICE_MAX_TURNS_PER_SESSION` | `15` | Voice turns per case. |

### Feature flags

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `ENABLE_VOICE` | `true` | `false` hides voice mode entirely. Voice also needs the provider keys above. |
| `ENABLE_AUDIO_AMBIENCE` | `true` | Parsed into the API config but not consumed by any code path yet; the player controls ambience volume in Settings. |
| `ENABLE_DEMO_MODE` | `false` | `true` forces demo mode even when a key is set. |

### Model choices

- **Dialogue: `gpt-6-luna`, `OPENAI_REASONING_EFFORT=none`.** It supports the Responses API and Structured
  Outputs, is OpenAI's most efficient model for focused high-volume work, and is cheap enough to spend a
  server-side repair call on any reply that fails validation. The larger `gpt-6.2-sol` and `gpt-6.2-astra`
  cost more and are unnecessary for 25 to 55 word in-character lines. With reasoning off, a probe
  turn took about 1.7 s, against about 6 s at the model's default effort, which matters in a nine-minute
  game. Override with `OPENAI_TEXT_MODEL`; if you pick a non-reasoning model, leave
  `OPENAI_REASONING_EFFORT` empty.
- **Transcription: `gpt-transcribe`.** V1 records a bounded push-to-talk clip (at most 20 s) and uploads
  it. `gpt-live-transcribe` is realtime-only and is not used.
- **Speech: `eleven_v4`** on ElevenLabs, with per-character delivery instructions from the scenario.

No model ever decides a clue unlock, the outcome, or what counts as the solution; those are
deterministic server code.

### Choosing ElevenLabs voices

Pick six voices from the ElevenLabs premade library and put their **voice IDs** (not names) in `.env`.
A working starting set, which you should audition by ear:

| Variable | Premade voice |
| -------- | ------------- |
| `ELEVENLABS_VOICE_ID_EVELYN` | Alice |
| `ELEVENLABS_VOICE_ID_SOREN` | Eric |
| `ELEVENLABS_VOICE_ID_JONAH` | Bill |
| `ELEVENLABS_VOICE_ID_CELIA` | Jessica |
| `ELEVENLABS_VOICE_ID_MARA` | Sarah |
| `ELEVENLABS_VOICE_ID_NARRATOR` | Daniel |

To find an ID, open the voice in the ElevenLabs Voices page and use "Copy voice ID", or call
`GET https://api.elevenlabs.io/v1/voices` with an API key that has the `voices_read` permission. To change a
voice, replace the ID and restart the API; no code change is needed. Use only voices you have the right
to use, and do not clone a real person. A character with no voice ID simply has no audio (captions still
show). The delivery direction for each character (for example Mara: "precise lower-mid female voice,
restrained warmth, measured pacing") lives in `apps/api/src/scenarios/case-001/characters/`.

## Infrastructure

```bash
bun run infra:up        # docker compose up -d: Postgres 16 on 127.0.0.1:5432, Redis 7 on 127.0.0.1:6379
```

Both ports bind to loopback only. The Postgres init script also creates a `deadair_test` database used by
the API integration tests. `docker compose down` stops them; add `-v` to wipe the database.

## Migrate and seed

```bash
bun run db:deploy       # prisma migrate deploy: applies committed migrations
bun run db:seed         # validates every scenario in the registry (scenario content is file-based)
```

Use `bun run db:migrate` (`prisma migrate dev`) while changing `prisma/schema.prisma`. Scenario content is
versioned in code (`apps/api/src/scenarios/`); only session data lives in PostgreSQL, so there is nothing to
load into the database.

## One-command development

After `bun install` and `cp .env.example .env`:

```bash
bun run dev
```

`scripts/dev.ts` checks that `.env` exists, runs `docker compose up -d --wait`, applies migrations, then
starts the API on `http://localhost:3001` and the web app on `http://localhost:3000` with prefixed output.
Ctrl+C stops both. Open <http://localhost:3000>.

Run the pieces separately with `bun run dev:api` and `bun run dev:web`.

## Play

### Text only (no voice credentials)

Leave `ELEVENLABS_API_KEY` empty, or set `ENABLE_VOICE=false`. The interface offers typed interrogation
only and never pretends audio is configured. If you do have `OPENAI_API_KEY` and `OPENAI_TEXT_MODEL`, the
suspects are live AI; otherwise see demo mode.

### Demo mode

Demo mode needs no provider accounts at all. It is active when `ENABLE_DEMO_MODE=true`, or when
`OPENAI_API_KEY` or `OPENAI_TEXT_MODEL` is empty. Suspects answer with authored, scripted lines chosen
by topic. The game is completable (the same clue rules, clock and outcome apply), but it is not AI:
every demo response is marked, and the interface shows a persistent `DEMO MODE - scripted responses,
not AI` badge. `GET /v1/health` reports `"ai": "demo"` or `"ai": "live"`.

### Voice mode

Set all of these, then restart the API:

```dotenv
OPENAI_API_KEY=...
OPENAI_TEXT_MODEL=gpt-6-luna
ELEVENLABS_API_KEY=...
ELEVENLABS_VOICE_ID_EVELYN=...   # and SOREN, JONAH, CELIA, MARA, NARRATOR
ENABLE_VOICE=true
```

In the game, switch to voice mode, press and hold the microphone button (or tap it, or use Space/Enter, to start and stop) and speak for up
to 20 seconds. The clip is transcribed, the transcript is shown with an Edit control, and the character's validated reply is spoken
with their voice and captioned. Voice mode degrades gracefully: denied microphone permission, an
unsupported browser, a transcription failure or a TTS failure each fall back to typing or captions with a
clear message. Audio is never stored. `GET /v1/health` reports which voice providers are active under
`voice`.

## Scripts

| Command | What it does |
| ------- | ------------ |
| `bun run dev` | Everything for local play (see above). |
| `bun run dev:api`, `dev:web` | One service. |
| `bun run build` | Builds the web app (the API has no build step; Bun runs TypeScript directly). |
| `bun run start` | Starts the API (`apps/api`). |
| `bun run typecheck`, `lint`, `test` | Quality gates. The API integration tests use the `deadair_test` database from `bun run infra:up`. |
| `bun run test:release` | Builds the web app and fails if any spoiler or secret string is in the client bundle (`scripts/check-client-leaks.ts`). |
| `bun run cleanup` | Deletes expired sessions and abandons stale briefings once, then exits. |
| `bun run db:generate`, `db:migrate`, `db:deploy`, `db:seed`, `db:studio` | Prisma. |

`test:release` takes about a minute and runs `next build` with `API_URL` and `SITE_URL` as currently set.
Pass `--no-build` to scan an existing `apps/web/.next` (`bun scripts/check-client-leaks.ts --no-build`).

## Deployment

```text
Browser ──HTTPS──> Vercel (Next.js web)  ──rewrite /v1/*──>  DigitalOcean App Platform (Bun API, 1 instance)
                                                                   ├── Managed PostgreSQL
                                                                   └── Upstash Redis (or managed Redis)
```

The browser only ever talks to the web origin. Next.js rewrites `/v1/*` to the API, so the session cookie is
first-party (`HttpOnly`, `SameSite=Lax`, `Secure` in production) and no browser CORS is involved in normal
use. `ALLOWED_ORIGINS` is still enforced as the Origin check for state-changing requests.

### 1. Database and Redis

Create a managed PostgreSQL 16 database (DigitalOcean Managed Database, Neon or Supabase) and a Redis
(Upstash or managed). Note both connection strings; append `?sslmode=require` to the Postgres URL if the
provider requires TLS. Redis is optional but recommended (see [known limitations](#known-limitations)).

### 2. API on DigitalOcean App Platform

1. In `deploy/do-app.yaml`, replace `OWNER/REPO` with your GitHub repository and `YOUR-WEB-DOMAIN` with the
   web origin (both `WEB_URL` and `ALLOWED_ORIGINS`).
2. Create the app: `doctl apps create --spec deploy/do-app.yaml`.
3. In the DO dashboard, fill in the `SECRET` values: `DATABASE_URL`, `REDIS_URL`, `SESSION_TOKEN_SECRET`,
   `COOKIE_SECRET` (32+ characters each), `OPENAI_API_KEY`, `ELEVENLABS_API_KEY`, the voice IDs and
   optionally `SENTRY_DSN`. Never commit them.
4. Deploy. The spec defines:
   - `api`: a Docker service built from `deploy/api.Dockerfile` (Bun), health check `GET /v1/health`,
     **one instance**.
   - `migrate`: a `PRE_DEPLOY` job running `bun run db:deploy` (`prisma migrate deploy`), the release step.
     A failed migration blocks the new version.
   - `cleanup`: an hourly scheduled job running `bun run cleanup` (retention and stale-briefing cleanup).
     The API also runs the same cleanup hourly in-process, so the job mainly guarantees it happens
     even when the API restarts often.
   - `TRUST_PROXY=true`, `TRUST_PROXY_HOPS=1` for App Platform's single proxy hop. If you put a CDN or WAF in
     front of the API, raise the hop count to match.

To build the image yourself: `docker build -f deploy/api.Dockerfile -t dead-air-api .`. The container runs
`bun run start` as a non-root user on port 3001; run `bun run db:deploy` and `bun run cleanup` in the same
image for the release and cleanup steps. A DigitalOcean Droplet running that image behind a TLS-terminating
proxy works equally well.

### 3. Web on Vercel

Import the repository and set the **Root Directory** to `apps/web`. Enable "Include source files outside of
the Root Directory" so the `packages/shared` workspace resolves. Set these for the **Production build**
(they are read at build time):

| Variable | Value |
| -------- | ----- |
| `API_URL` | The public HTTPS origin of the API, for example `https://dead-air-api-xxxxx.ondigitalocean.app`. The `/v1` rewrite is baked in when the app is built, so changing it requires a redeploy. |
| `SITE_URL` | The public HTTPS origin of the web app. |

Do not add any provider key to Vercel; the web app does not use one. Then confirm
`ALLOWED_ORIGINS` and `WEB_URL` on the API equal the web origin exactly.

### Production checklist

- HTTPS everywhere; `NODE_ENV=production` on the API.
- `ALLOWED_ORIGINS` is the web origin only.
- Secrets are 32+ random characters and set only as platform secrets.
- Migrations run as the release step; `GET /v1/health` is green.
- `bun run test:release` passes against the production `API_URL`/`SITE_URL`.
- Exactly one API instance.

## Known limitations

- **Single API instance.** The per-session event bus behind the SSE stream (`/v1/sessions/:id/events`) is
  in-process. With two or more instances, a turn handled by one would not reach a stream held by another.
  Run one instance. Scaling out needs a shared pub/sub (for example Redis) behind `EventBus`.
- **No pause.** The case clock is server-owned and never stops once started (about 9 minutes, hard cap
  9:30). There is no pause or save-and-resume of the clock; reloading the page resumes the live session.
- **Redis down means per-instance limits.** If `REDIS_URL` is empty or Redis is unreachable, the turn
  and voice rate limits, turn locks and the TTS cache fall back to process memory. They still work on one
  instance but reset on restart. Session-creation limits (3 per IP per hour) are stored in PostgreSQL and
  are unaffected.
- **SSE through a proxy.** The live clock and event stream passes through the Next.js rewrite (configured with
  a 15-minute proxy timeout, no compression). Platforms with a shorter proxy timeout can cut the stream;
  the client reconnects automatically and recovers state from the API, but a very short limit will make
  the connection indicator flicker.
- **Regenerating assets.** Images (`bun --env-file=.env scripts/assets/gen-images.ts`) call the OpenAI Images
  API and cost money; audio (`bun scripts/assets/gen-audio.ts`) needs `oggenc` and is deterministic.
  Generated files are committed, so you only need either script to change art or sound. See
  [docs/asset-credits.md](docs/asset-credits.md).
- **One case.** Case 001 is the only scenario; the registry and `scenarioVersion` stored on every session
  are the extension point for more.
- **Voice quality is by ear.** Voice IDs are suggestions from the premade library; audition them and swap
  as you like.

## Documentation

- [docs/architecture.md](docs/architecture.md): services, request flows, security, data model, V1 coverage map.
- [docs/scenario-case-001.md](docs/scenario-case-001.md): developer spoiler map of the case (contains the solution).
- [docs/asset-credits.md](docs/asset-credits.md): provenance of every shipped image and sound.
- `DEAD_AIR_PRD.md`: the product specification.
