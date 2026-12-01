import type { Context, ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorCode } from '@dead-air/shared';
import type { AppEnv } from '../app.js';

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

/** Builds the PRD §10.4 error envelope response and echoes the request id. */
function envelope(
  c: Context<AppEnv>,
  status: number,
  code: ErrorCode,
  message: string,
  retryable: boolean,
) {
  const requestId = c.get('requestId');
  c.header('x-request-id', requestId);
  return c.json({ error: { code, message, requestId, retryable } }, status as ContentfulStatusCode);
}

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  if (err instanceof ApiError) {
    return envelope(c, err.status, err.code, err.message, err.retryable);
  }
  // Malformed JSON bodies surface as SyntaxError from c.req.json().
  if (err instanceof SyntaxError) {
    return envelope(c, 400, 'INVALID_REQUEST', 'Malformed request body', false);
  }
  if (err instanceof HTTPException && err.status >= 400 && err.status < 500) {
    return envelope(c, err.status, 'INVALID_REQUEST', 'Invalid request', false);
  }
  c.get('deps').logger.error({ err, requestId: c.get('requestId') }, 'unhandled error');
  return envelope(c, 500, 'INTERNAL_ERROR', 'Internal server error', false);
};

export const notFoundHandler: NotFoundHandler<AppEnv> = (c) =>
  envelope(c, 404, 'INVALID_REQUEST', 'Route not found', false);
