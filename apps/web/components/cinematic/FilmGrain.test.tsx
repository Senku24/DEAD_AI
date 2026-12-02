import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GRAIN_SRC, FilmGrain } from './FilmGrain';

describe('FilmGrain', () => {
  it('defaults to the inline SVG noise at 4% opacity and is hidden from assistive tech', () => {
    render(<FilmGrain />);
    const el = screen.getByTestId('film-grain');
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el.style.opacity).toBe('0.04');
    expect(el.style.backgroundImage).toContain('data:image/svg+xml');
    expect(DEFAULT_GRAIN_SRC.startsWith('data:image/svg+xml')).toBe(true);
  });

  it('accepts a custom texture src', () => {
    render(<FilmGrain src="/assets/textures/film-grain.webp" />);
    expect(screen.getByTestId('film-grain').style.backgroundImage).toContain('film-grain.webp');
  });
});
