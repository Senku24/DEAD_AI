import { z } from 'zod';
import {
  AccusationResponseSchema,
  ApiErrorSchema,
  CaseReportSchema,
  CharacterIdSchema,
  ConversationMessageSchema,
  CreateSessionResponseSchema,
  SCENARIO_ID,
  SessionStateSchema,
  StartSessionResponseSchema,
  TranscriptionResponseSchema,
  type AccusationResponse,
  type CaseReport,
  type CharacterId,
  type ClueId,
  type ConversationMessage,
  type CreateSessionResponse,
  type ErrorCode,
  type NarrationRequest,
  type SessionMode,
  type SessionState,
  type StartSessionResponse,
  type TranscriptionResponse,
  type TurnRequest,
  type TurnResponse,
  CurrentSessionResponseSchema,
  PresentClueResponseSchema,
  TurnResponseSchema,
  type CurrentSessionResponse,
  type PresentClueResponse,
} from '@dead-air/shared';

const CSRF_COOKIE = 'da_csrf';
const CSRF_HEADER = 'x-csrf-token';
const BASE = '/v1';

export class ApiClientError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly status: number;

  constructor(code: ErrorCode, message: string, opts: { retryable?: boolean; status?: number } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.retryable = opts.retryable ?? false;
    this.status = opts.status ?? 0;
  }
}

/** The API (or its database) is down or unreachable: a 503, or no response at all. */
export function isServiceUnavailable(err: unknown): boolean {
  return err instanceof ApiClientError && (err.status === 503 || err.status === 0);
}

export type CurrentSession = CurrentSessionResponse;
export type { PresentClueResponse };

const MessagesSchema = z.array(ConversationMessageSchema);
const TranscriptsSchema = z.record(CharacterIdSchema, z.array(ConversationMessageSchema));

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === CSRF_COOKIE) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

/** Performs the request; resolves with a 2xx Response, otherwise throws ApiClientError. */
async function send(path: string, opts: RequestOptions = {}): Promise<Response> {
  const method = opts.method ?? 'GET';
  const headers = new Headers();
  if (method !== 'GET') {
    const csrf = readCsrfCookie();
    if (csrf) headers.set(CSRF_HEADER, csrf);
  }
  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(opts.json);
  } else if (opts.form) {
    body = opts.form;
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body,
      credentials: 'include',
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    throw new ApiClientError('INTERNAL_ERROR', 'Network request failed', {
      retryable: true,
      status: 0,
    });
  }

  if (res.ok) return res;

  let envelope: z.infer<typeof ApiErrorSchema> | null = null;
  try {
    const parsed = ApiErrorSchema.safeParse(await res.json());
    if (parsed.success) envelope = parsed.data;
  } catch {
    // non-JSON error body; falls through to the generic error below
  }
  if (envelope) {
    const { code, message, retryable } = envelope.error;
    throw new ApiClientError(code, message, { retryable, status: res.status });
  }
  throw new ApiClientError('INTERNAL_ERROR', `Request failed with status ${res.status}`, {
    retryable: res.status >= 500,
    status: res.status,
  });
}

async function request<S extends z.ZodType>(
  schema: S,
  path: string,
  opts: RequestOptions = {},
): Promise<z.infer<S>> {
  const res = await send(path, opts);
  let raw: unknown;
  try {
    raw = await res.json();
  } catch {
    throw new ApiClientError('INTERNAL_ERROR', 'Response was not valid JSON', {
      status: res.status,
    });
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError('INTERNAL_ERROR', 'Response did not match the expected shape', {
      status: res.status,
    });
  }
  return parsed.data;
}

const session = (sessionId: string) => `/sessions/${encodeURIComponent(sessionId)}`;
const character = (sessionId: string, characterId: CharacterId) =>
  `${session(sessionId)}/characters/${encodeURIComponent(characterId)}`;

export const api = {
  createSession(
    mode: SessionMode,
    locale = typeof navigator === 'undefined' ? 'en' : navigator.language || 'en',
  ): Promise<CreateSessionResponse> {
    return request(CreateSessionResponseSchema, '/sessions', {
      method: 'POST',
      json: { scenarioId: SCENARIO_ID, mode, locale },
    });
  },

  currentSession(): Promise<CurrentSession> {
    return request(CurrentSessionResponseSchema, '/sessions/current');
  },

  start(sessionId: string): Promise<StartSessionResponse> {
    return request(StartSessionResponseSchema, `${session(sessionId)}/start`, { method: 'POST' });
  },

  state(sessionId: string): Promise<SessionState> {
    return request(SessionStateSchema, `${session(sessionId)}/state`);
  },

  messages(sessionId: string, characterId: CharacterId): Promise<ConversationMessage[]> {
    return request(MessagesSchema, `${character(sessionId, characterId)}/messages`);
  },

  turn(
    sessionId: string,
    characterId: CharacterId,
    body: TurnRequest,
    signal?: AbortSignal,
  ): Promise<TurnResponse> {
    return request(TurnResponseSchema, `${character(sessionId, characterId)}/turns`, {
      method: 'POST',
      json: body,
      signal,
    });
  },

  presentClue(
    sessionId: string,
    characterId: CharacterId,
    clueId: ClueId,
  ): Promise<PresentClueResponse> {
    return request(PresentClueResponseSchema, `${character(sessionId, characterId)}/present-clue`, {
      method: 'POST',
      json: { clueId },
    });
  },

  transcribe(
    sessionId: string,
    blob: Blob,
    mime: string,
    durationMs: number,
  ): Promise<TranscriptionResponse> {
    const form = new FormData();
    const ext = mime.split('/')[1] ?? 'webm';
    form.append('audio', blob.type === mime ? blob : new Blob([blob], { type: mime }), `utterance.${ext}`);
    // The API runtime drops a part's Content-Type, so the mime travels as its own field too.
    form.append('mime', mime);
    form.append('durationMs', String(Math.round(durationMs)));
    return request(TranscriptionResponseSchema, `${session(sessionId)}/voice/transcription`, {
      method: 'POST',
      form,
    });
  },

  /** Audio stream (not JSON); the caller consumes the body. */
  speech(
    sessionId: string,
    characterId: CharacterId,
    turnId: string,
    signal?: AbortSignal,
  ): Promise<Response> {
    return send(`${session(sessionId)}/voice/speech`, {
      method: 'POST',
      json: { characterId, turnId },
      signal,
    });
  },

  /** Audio stream (not JSON); the caller consumes the body. */
  narration(
    sessionId: string,
    script: NarrationRequest['script'],
    signal?: AbortSignal,
  ): Promise<Response> {
    return send(`${session(sessionId)}/voice/narration`, {
      method: 'POST',
      json: { script },
      signal,
    });
  },

  accuse(sessionId: string, suspectId: CharacterId): Promise<AccusationResponse> {
    return request(AccusationResponseSchema, `${session(sessionId)}/accusation`, {
      method: 'POST',
      json: { suspectId },
    });
  },

  complete(sessionId: string): Promise<CaseReport> {
    return request(CaseReportSchema, `${session(sessionId)}/complete`, { method: 'POST' });
  },

  reveal(sessionId: string): Promise<AccusationResponse> {
    return request(AccusationResponseSchema, `${session(sessionId)}/reveal`);
  },

  transcripts(sessionId: string): Promise<Record<CharacterId, ConversationMessage[]>> {
    return request(TranscriptsSchema, `${session(sessionId)}/transcripts`);
  },

  async deleteSession(sessionId: string): Promise<void> {
    await send(session(sessionId), { method: 'DELETE' });
  },
};

export function eventsUrl(sessionId: string): string {
  return `${BASE}${session(sessionId)}/events`;
}
