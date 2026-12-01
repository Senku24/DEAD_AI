import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '@dead-air/shared';
import { ApiError, ERROR_HTTP } from './errors';

describe('ApiError defaults', () => {
  const table = [
    ['SESSION_NOT_FOUND', 404, false],
    ['SESSION_EXPIRED', 410, false],
    ['INVALID_PHASE', 409, false],
    ['RATE_LIMITED', 429, true],
    ['INVALID_CHARACTER', 400, false],
    ['INVALID_CLUE', 400, false],
    ['INVALID_REQUEST', 400, false],
    ['AI_UNAVAILABLE', 503, true],
    ['VOICE_UNAVAILABLE', 503, false],
    ['TRANSCRIPTION_FAILED', 502, true],
    ['SPEECH_FAILED', 502, true],
    ['INTERNAL_ERROR', 500, false],
  ] as const;

  it.each(table)('%s -> %i retryable=%s', (code, status, retryable) => {
    const err = new ApiError(code);
    expect(err).toBeInstanceOf(Error);
    expect(err.code).toBe(code);
    expect(err.status).toBe(status);
    expect(err.retryable).toBe(retryable);
    expect(err.message).toBe(code);
  });

  it('covers every error code', () => {
    expect(Object.keys(ERROR_HTTP).sort()).toEqual([...ERROR_CODES].sort());
  });

  it('accepts message and overrides', () => {
    const err = new ApiError('INTERNAL_ERROR', 'boom', { status: 507, retryable: true });
    expect(err.message).toBe('boom');
    expect(err.status).toBe(507);
    expect(err.retryable).toBe(true);
    expect(err.name).toBe('ApiError');
  });
});
