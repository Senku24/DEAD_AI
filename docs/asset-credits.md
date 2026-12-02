# Asset credits and provenance

All images shipped in `apps/web/public/assets/` are original to this project. No stock images, film stills,
hotlinked images or third-party artwork are used. Everything is reproducible with
`bun --env-file=.env scripts/assets/gen-images.ts` (raw model output is cached, gitignored, in
`scripts/assets/.cache/`).

Generation model: OpenAI Images API, `gpt-image-2.6-sunburst`, quality `high`, run 2026-12-02. Prompts are the
PRD §8.2–8.4 subject prompts plus the PRD §8.1 global art direction (verbatim). Backgrounds and evidence art
additionally carry the suffix "Empty scene: absolutely no people ..." because the first pass added unwanted
people to rooms that host UI portraits. Model output was cropped/resized with `sharp` and encoded as WebP
(quality <= 78, each file <= 350KB).

## Brand (`brand/`)

| File | Provenance |
| ---- | ---------- |
| `dead-air-mark.svg` | hand-authored SVG (reel ring interrupted by a vertical silence gap, waveform fading into the gap) |
| `favicon.svg` | hand-authored SVG (simplified mark for 16px) |
| `dead-air-wordmark.svg` | hand-authored SVG; "DEAD AIR" outlines extracted from Cormorant Garamond SemiBold (SIL OFL 1.1) and converted to paths, so it renders without the web font |
| `og-dead-air.webp` | composited with `sharp` from the generated landing background + the mark and wordmark SVGs, 2026-12-02 |

## Characters (`characters/`) - original generated, gpt-image-2.6-sunburst, 2026-12-02, 1024x1280

`evelyn.webp`, `soren.webp`, `jonah.webp`, `celia.webp`, `mara.webp`. All subjects are fictional; the people
depicted do not exist.

## Backgrounds (`backgrounds/`) - original generated, gpt-image-2.6-sunburst, 2026-12-02, 1920x1080

`landing-vesper-house.webp`, `grand-hall.webp`, `echo-room.webp`, `archive.webp`, `study.webp`,
`security-office.webp`, `conservatory.webp`, `accusation.webp`, `reveal.webp`.

## Evidence (`evidence/`) - original generated, gpt-image-2.6-sunburst, 2026-12-02

`casefile-cover.webp` (960x1280), `tape.webp`, `access-card.webp`, `medical-paper.webp`,
`audio-waveform.webp` (1200x800).

## Textures (`textures/`) - procedural, 2026-12-02 (no model, seeded PRNG, wrap-around blur so they tile)

| File | Notes |
| ---- | ----- |
| `film-grain.webp` | 220x220 seamless monochrome gaussian grain, lossless |
| `archival-paper.webp` | 1024x1024 seamless warm grey paper mottling, fibres and tooth |
| `dark-leather.webp` | 1024x1024 seamless pebbled dark leather |

## Audio (`audio/`)

Procedural; provenance is recorded by Task 22 (`scripts/assets/gen-audio.ts`).

## Fonts

Cormorant Garamond, DM Sans and IBM Plex Mono, all SIL Open Font License 1.1. Full notices are in
`apps/web/public/fonts/LICENSES.md`.
