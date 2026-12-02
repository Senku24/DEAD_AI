import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FILM_GRAIN_SRC, FilmGrain } from './FilmGrain';

describe('FilmGrain', () => {
  it('defaults to the generated grain tile at 4% opacity and is hidden from assistive tech', () => {
    render(<FilmGrain />);
    const el = screen.getByTestId('film-grain');
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.style.opacity).toBe('0.04');
    expect(FILM_GRAIN_SRC).toBe('/assets/textures/film-grain.webp');
    expect(el.style.backgroundImage).toContain(FILM_GRAIN_SRC);
  });

  it('accepts a custom texture src', () => {
    render(<FilmGrain src="/assets/textures/film-grain.webp" />);
    expect(screen.getByTestId('film-grain').style.backgroundImage).toContain('film-grain.webp');
  });
});
