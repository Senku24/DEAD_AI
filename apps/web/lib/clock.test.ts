import { describe, expect, it } from 'vitest';
import { remaining, serverOffset } from './clock';

describe('server clock', () => {
  it('computes the offset between server and client time', () => {
    const client = Date.parse('2026-01-01T00:00:00.000Z');
    expect(serverOffset('2026-01-01T00:00:02.000Z', client)).toBe(2000);
    expect(serverOffset('2025-12-31T23:59:59.000Z', client)).toBe(-1000);
  });

  it('returns server-correct whole seconds using the offset', () => {
    const deadline = '2026-01-01T00:05:00.000Z';
    const clientNow = Date.parse('2026-01-01T00:00:00.000Z');
    // Server is 2s ahead of the client, so only 298s remain.
    expect(remaining(deadline, 2000, clientNow)).toBe(298);
    expect(remaining(deadline, 0, clientNow)).toBe(300);
  });

  it('rounds partial seconds up and never goes below zero', () => {
    const deadline = '2026-01-01T00:00:10.000Z';
    const t0 = Date.parse('2026-01-01T00:00:00.000Z');
    expect(remaining(deadline, 0, t0 + 9_500)).toBe(1);
    expect(remaining(deadline, 0, t0 + 10_000)).toBe(0);
    expect(remaining(deadline, 2000, t0 + 30_000)).toBe(0);
  });

  it('accepts a numeric deadline and returns 0 for an unparsable one', () => {
    expect(remaining(10_000, 0, 4_000)).toBe(6);
    expect(remaining('not-a-date', 0, 0)).toBe(0);
  });
});
