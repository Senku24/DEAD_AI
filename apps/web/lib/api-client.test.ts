import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiClientError, eventsUrl } from './api-client';

const SESSION_ID = 'sess_1';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'da_csrf=csrf-abc; path=/';
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = 'da_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

const startOk = {
  phase: 'INTERROGATION',
  serverNow: '2026-01-01T00:00:00.000Z',
  phaseEndsAt: '2026-01-01T00:05:00.000Z',
  deadlineAt: '2026-01-01T00:06:45.000Z',
};

describe('api client', () => {
  it('sends credentials and the CSRF header from the da_csrf cookie', async () => {
    fetchMock.mockResolvedValueOnce(json(startOk));
    await api.start(SESSION_ID);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/v1/sessions/${SESSION_ID}/start`);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(new Headers(init?.headers).get('x-csrf-token')).toBe('csrf-abc');
  });

  it('does not send a CSRF header on GET requests', async () => {
    fetchMock.mockResolvedValueOnce(json({ sessionId: SESSION_ID, phase: 'INTERROGATION' }));
    await api.currentSession();
    const [, init] = fetchMock.mock.calls[0]!;
    expect(new Headers(init?.headers).has('x-csrf-token')).toBe(false);
  });

  it('rejects a response that fails schema parsing with INTERNAL_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(json({ phase: 'NOPE' }));
    const err = await api.start(SESSION_ID).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ code: 'INTERNAL_ERROR', status: 200 });
  });

  it('maps an error envelope to ApiClientError fields', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        { error: { code: 'RATE_LIMITED', message: 'Slow down', requestId: 'r1', retryable: true } },
        429,
      ),
    );
    const err = await api.start(SESSION_ID).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
      status: 429,
      message: 'Slow down',
    });
  });

  it('maps a non-envelope error body to INTERNAL_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>bad gateway</html>', { status: 502 }));
    const err = await api.state(SESSION_ID).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'INTERNAL_ERROR', status: 502 });
  });

  it('maps a network failure to a retryable INTERNAL_ERROR with status 0', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err = await api.state(SESSION_ID).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ code: 'INTERNAL_ERROR', retryable: true, status: 0 });
  });

  it('posts a turn body as JSON to the character route', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        turnId: 't1',
        characterId: 'mara',
        dialogue: 'I was in the control room.',
        emotion: 'calm',
        delivery: 'normal',
        newClues: [],
        remainingSeconds: 200,
        fallback: false,
        demo: false,
      }),
    );
    await api.turn(SESSION_ID, 'mara', { text: 'Where were you?', mode: 'TEXT' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/v1/sessions/${SESSION_ID}/characters/mara/turns`);
    expect(JSON.parse(String(init?.body))).toEqual({ text: 'Where were you?', mode: 'TEXT' });
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
  });

  it('uploads transcription audio as multipart with durationMs', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ transcript: 'hello', transcriptToken: 'tok', expiresAt: '2026-01-01T00:01:00.000Z' }),
    );
    const blob = new Blob(['x'], { type: 'audio/webm' });
    await api.transcribe(SESSION_ID, blob, 'audio/webm', 4200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/v1/sessions/${SESSION_ID}/voice/transcription`);
    const body = init?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('durationMs')).toBe('4200');
    expect((body.get('audio') as Blob).type).toBe('audio/webm');
    expect(new Headers(init?.headers).has('content-type')).toBe(false);
  });

  it('returns the raw Response for audio endpoints', async () => {
    fetchMock.mockResolvedValueOnce(new Response('audio', { headers: { 'content-type': 'audio/mpeg' } }));
    const res = await api.speech(SESSION_ID, 'mara', 't1');
    expect(res).toBeInstanceOf(Response);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/v1/sessions/${SESSION_ID}/voice/speech`);
    expect(JSON.parse(String(init?.body))).toEqual({ characterId: 'mara', turnId: 't1' });
  });

  it('throws the error envelope for a failing audio endpoint', async () => {
    fetchMock.mockResolvedValueOnce(
      json(
        { error: { code: 'SPEECH_FAILED', message: 'No', requestId: 'r', retryable: false } },
        502,
      ),
    );
    await expect(api.narration(SESSION_ID, 'opening')).rejects.toMatchObject({
      code: 'SPEECH_FAILED',
      status: 502,
    });
  });

  it('handles 204 for deleteSession', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api.deleteSession(SESSION_ID)).resolves.toBeUndefined();
  });

  it('builds the events URL', () => {
    expect(eventsUrl(SESSION_ID)).toBe(`/v1/sessions/${SESSION_ID}/events`);
  });
});
