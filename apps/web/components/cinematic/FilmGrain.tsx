import type { CSSProperties } from 'react';

const NOISE_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'>" +
  "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/>" +
  "<feColorMatrix type='saturate' values='0'/></filter>" +
  "<rect width='100%' height='100%' filter='url(%23n)'/></svg>";

/** Inline noise tile; used until the generated /assets/textures/film-grain.webp is supplied via `src`. */
export const DEFAULT_GRAIN_SRC = `data:image/svg+xml;utf8,${NOISE_SVG}`;

export interface FilmGrainProps {
  /** Optional texture URL (e.g. /assets/textures/film-grain.webp). Defaults to the inline SVG noise. */
  src?: string;
  /** 0.03–0.05 per PRD §2.5. */
  opacity?: number;
}

export function FilmGrain({ src = DEFAULT_GRAIN_SRC, opacity = 0.04 }: FilmGrainProps) {
  const style: CSSProperties = {
    backgroundImage: `url("${src}")`,
    backgroundSize: '220px 220px',
    opacity,
  };
  return (
    <div
      aria-hidden="true"
      data-testid="film-grain"
      className="film-grain pointer-events-none fixed -inset-[10%] z-50 mix-blend-overlay"
      style={style}
    />
  );
}
