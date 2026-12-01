import type { ErrorCode } from '@dead-air/shared';

export const ERROR_HTTP: Record<ErrorCode, { status: number; retryable: boolean }> = {
  SESSION_NOT_FOUND: { status: 404, retryable: false },
  SESSION_EXPIRED: { status: 410, retryable: false },
  INVALID_PHASE: { status: 409, retryable: false },
  RATE_LIMITED: { status: 429, retryable: true },
  INVALID_CHARACTER: { status: 400, retryable: false },
  INVALID_CLUE: { status: 400, retryable: false },
  INVALID_REQUEST: { status: 400, retryable: false },
  AI_UNAVAILABLE: { status: 503, retryable: true },
  VOICE_UNAVAILABLE: { status: 503, retryable: false },
  TRANSCRIPTION_FAILED: { status: 502, retryable: true },
  SPEECH_FAILED: { status: 502, retryable: true },
  INTERNAL_ERROR: { status: 500, retryable: false },
};

/** Public API error: carries the wire error code plus HTTP status and retry hint. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(code: ErrorCode, message?: string, opts?: { status?: number; retryable?: boolean }) {
    super(message ?? code);
    this.name = 'ApiError';
    this.code = code;
    this.status = opts?.status ?? ERROR_HTTP[code].status;
    this.retryable = opts?.retryable ?? ERROR_HTTP[code].retryable;
  }
}
