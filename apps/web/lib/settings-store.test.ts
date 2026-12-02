import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, useSettings } from './settings-store';

beforeEach(() => useSettings.getState().reset());

describe('settings store', () => {
  it('starts with sound on but low', () => {
    const s = useSettings.getState();
    expect(s.master).toBeGreaterThan(0);
    expect(s.master).toBeLessThanOrEqual(0.7);
    expect(s.narration).toBe('read');
    expect(s.micDeviceId).toBeNull();
  });

  it('clamps volumes to 0..1 and persists to localStorage', () => {
    useSettings.getState().set({ master: 3, voice: -1, textSize: 'large' });
    const s = useSettings.getState();
    expect(s.master).toBe(1);
    expect(s.voice).toBe(0);
    expect(s.textSize).toBe('large');
    const stored = JSON.parse(window.localStorage.getItem('dead-air:settings') ?? '{}');
    expect(stored.state.textSize).toBe('large');
    expect(stored.state).not.toHaveProperty('set');
  });

  it('reset restores defaults', () => {
    useSettings.getState().set({ effects: 0.1 });
    useSettings.getState().reset();
    expect(useSettings.getState().effects).toBe(DEFAULT_SETTINGS.effects);
  });
});
