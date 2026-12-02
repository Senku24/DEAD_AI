import type { CSSProperties } from 'react';
import { IMAGE_ASSETS } from '@/lib/asset-manifest';

/** Seamless 220px monochrome grain tile (procedural; see scripts/assets/gen-images.ts). */
export const FILM_GRAIN_SRC = IMAGE_ASSETS.textures.filmGrain;

export interface FilmGrainProps {
  /** Optional texture URL. Defaults to the generated film-grain tile. */
  src?: string;
  /** 0.03–0.05 per PRD §2.5. */
  opacity?: number;
}

export function FilmGrain({ src = FILM_GRAIN_SRC, opacity = 0.04 }: FilmGrainProps) {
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
