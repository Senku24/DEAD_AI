import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { CharacterTurn, SessionEvent, SessionState, TurnResponse } from '@dead-air/shared';
import { createApp, type AppDeps } from '../app';
import { loadConfig } from '../config/env';
import type { PrismaClient } from '../db/client';
import { createLogger } from '../logger';
import { ProviderError } from '../providers/llm/types';
import { case001 } from '../scenarios/case-001';
import { EventBus } from '../services/infra/event-bus';
import { MemoryKv } from '../services/infra/kv';
import { signTranscriptToken } from '../services/voice/transcript-token';
import { FakeLlm } from '../test/fakes';
import { resetTestDb } from '../test/setup-db';

const ORIGIN = 'http://localhost:3000';
const T0 = new Date('2026-03-01T12:00:00Z');
const TOKEN_SECRET = 'token-secret-for-tests-32chars-min';

const validTurn = (dialogue: string, extra: Partial<CharacterTurn> = {}): CharacterTurn => ({
  dialogue,
  emotion: 'calm',
  delivery: 'measured',
  assertedFactIds: [],
  candidateClueIds: [],
  disclosureIds: [],
  memoryUpdate: { learnedClaims: [], emotionalShift: 0, currentStance: 'guarded' },
  ...extra,
});

let prisma: PrismaClient;
let clock: Date;
let bus: EventBus;
let fakeLlm: FakeLlm;
let app: ReturnType<typeof createApp>;

function buildApp() {
  const config = loadConfig({
    DATABASE_URL: 'postgres://x',
    SESSION_TOKEN_SECRET: TOKEN_SECRET,
    COOKIE_SECRET: 'cookie-secret-for-tests-32chars-min',
    ALLOWED_ORIGINS: ORIGIN,
    ENABLE_DEMO_MODE: 'true',
    TRUST_PROXY: 'true',
  });
  const deps: AppDeps = {
    config,
    prisma,
    kv: new MemoryKv(() => clock.getTime()),
    llm: fakeLlm,
    stt: null,
    tts: null,
    bus,
    logger: createLogger('silent'),
    now: () => clock,
  };
  return createApp(deps);
}

beforeEach(async () => {
  prisma = await resetTestDb();
  clock = new Date(T0);
  bus = new EventBus();
  fakeLlm = new FakeLlm();
  app = buildApp();
});

afterAll(async () => {
  await prisma?.$disconnect();
});

interface Player {
  sessionId: string;
  cookie: string;
  csrf: string;
}

function parseCookies(res: Response): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const [name, ...rest] = (pair ?? '').split('=');
    if (name) jar[name] = rest.join('=');
  }
  return jar;
}

async function startSession(): Promise<Player> {
  const createRes = await app.request('/v1/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '10.0.0.1' },
    body: JSON.stringify({ scenarioId: 'dead-air-case-001', mode: 'TEXT', locale: 'en' }),
  });
  expect(createRes.status).toBe(201);
  const { sessionId } = (await createRes.json()) as { sessionId: string };
  const jar = parseCookies(createRes);
  const player: Player = {
    sessionId,
    cookie: `da_session=${jar.da_session}; da_csrf=${jar.da_csrf}`,
    csrf: jar.da_csrf!,
  };
  const startRes = await app.request(`/v1/sessions/${sessionId}/start`, {
    method: 'POST',
    headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
  });
  expect(startRes.status).toBe(200);
  return player;
}

async function sendTurn(player: Player, cid: string, body: Record<string, unknown>) {
  return app.request(`/v1/sessions/${player.sessionId}/characters/${cid}/turns`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      cookie: player.cookie,
      'x-csrf-token': player.csrf,
    },
    body: JSON.stringify(body),
  });
}

async function presentClue(player: Player, cid: string, clueId: string) {
  return app.request(`/v1/sessions/${player.sessionId}/characters/${cid}/present-clue`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      cookie: player.cookie,
      'x-csrf-token': player.csrf,
    },
    body: JSON.stringify({ clueId }),
  });
}

describe('turns and evidence routes (integration)', () => {
  it('unlocks clue_medical_window on Soren turn, publishes clue.discovered, and deduplicates repeats', async () => {
    const player = await startSession();
    const events: SessionEvent[] = [];
    const unsub = bus.subscribe(player.sessionId, (e) => events.push(e));

    fakeLlm.enqueue(validTurn('He died between 9:04 and 9:09, detective.'));
    fakeLlm.enqueue(validTurn('I already told you what I saw.'));

    const r1 = await sendTurn(player, 'soren', { text: 'when did he die', mode: 'TEXT' });
    expect(r1.status).toBe(200);
    const b1 = (await r1.json()) as TurnResponse;
    expect(b1.newClues).toHaveLength(1);
    expect(b1.newClues[0]?.id).toBe('clue_medical_window');
    expect(b1.fallback).toBe(false);

    expect(events).toEqual([
      expect.objectContaining({
        type: 'clue.discovered',
        clue: expect.objectContaining({ id: 'clue_medical_window' }),
      }),
    ]);

    const stateRes = await app.request(`/v1/sessions/${player.sessionId}/state`, {
      headers: { cookie: player.cookie },
    });
    const state = (await stateRes.json()) as SessionState;
    expect(state.clues.map((c) => c.id)).toContain('clue_medical_window');

    const r2 = await sendTurn(player, 'soren', { text: 'when did he die', mode: 'TEXT' });
    expect(r2.status).toBe(200);
    const b2 = (await r2.json()) as TurnResponse;
    expect(b2.newClues).toEqual([]);
    unsub();
  });

  it('isolates per-character histories and context passed to LLM', async () => {
    const player = await startSession();
    const sorenReply = 'UNIQUE_SOREN_ALIBI_MARKER';
    fakeLlm.enqueue(validTurn(sorenReply));
    fakeLlm.enqueue(validTurn('I heard nothing from the study.'));

    await sendTurn(player, 'soren', { text: 'SOREN_QUESTION_MARKER', mode: 'TEXT' });
    await sendTurn(player, 'evelyn', { text: 'Did you hear anything?', mode: 'TEXT' });

    const sorenMsgs = await app.request(`/v1/sessions/${player.sessionId}/characters/soren/messages`, {
      headers: { cookie: player.cookie },
    });
    const evelynMsgs = await app.request(
      `/v1/sessions/${player.sessionId}/characters/evelyn/messages`,
      { headers: { cookie: player.cookie } },
    );
    const sorenList = (await sorenMsgs.json()) as { content: string }[];
    const evelynList = (await evelynMsgs.json()) as { content: string }[];
    expect(sorenList.map((m) => m.content)).toEqual(['SOREN_QUESTION_MARKER', sorenReply]);
    expect(evelynList.map((m) => m.content)).toEqual([
      'Did you hear anything?',
      'I heard nothing from the study.',
    ]);

    const evelynReq = fakeLlm.requests[1]!;
    const serialized = JSON.stringify(evelynReq);
    expect(serialized).not.toContain(sorenReply);
    expect(serialized).not.toContain('SOREN_QUESTION_MARKER');
  });

  it('rejects presenting undiscovered clue with 400 INVALID_CLUE and unlocks clue_access_log when medical window is presented to Jonah', async () => {
    const player = await startSession();

    const bad = await presentClue(player, 'jonah', 'clue_access_log');
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: { code: string } }).error.code).toBe('INVALID_CLUE');

    fakeLlm.enqueue(validTurn('He died between 9:04 and 9:09.'));
    await sendTurn(player, 'soren', { text: 'when did he die', mode: 'TEXT' });

    const okPresent = await presentClue(player, 'jonah', 'clue_medical_window');
    expect(okPresent.status).toBe(200);

    fakeLlm.enqueue(validTurn('Fine. Let me check the keycard log.'));
    const r = await sendTurn(player, 'jonah', { text: 'anything?', mode: 'TEXT' });
    expect(r.status).toBe(200);
    const body = (await r.json()) as TurnResponse;
    expect(body.newClues.map((c) => c.id)).toContain('clue_access_log');
  });

  it('returns presented evidence with the question in the transcript', async () => {
    const player = await startSession();
    fakeLlm.enqueue(validTurn('He died between 9:04 and 9:09.'));
    await sendTurn(player, 'soren', { text: 'when did he die', mode: 'TEXT' });
    fakeLlm.enqueue(validTurn('Fine. Let me check the keycard log.'));
    await sendTurn(player, 'jonah', {
      text: 'explain this',
      mode: 'TEXT',
      presentedClueIds: ['clue_medical_window'],
    });
    const res = await app.request(`/v1/sessions/${player.sessionId}/characters/jonah/messages`, {
      headers: { origin: ORIGIN, cookie: player.cookie },
    });
    expect(res.status).toBe(200);
    const messages = (await res.json()) as { role: string; content: string; presentedClueIds?: string[] }[];
    const question = messages.find((m) => m.role === 'USER' && m.content === 'explain this');
    expect(question?.presentedClueIds).toEqual(['clue_medical_window']);
    expect(messages.find((m) => m.role === 'CHARACTER')?.presentedClueIds).toBeUndefined();
  });

  it('handles provider failure with fallback:true, turn.fallback event, USER kept and no CHARACTER stored', async () => {
    const player = await startSession();
    fakeLlm.enqueueError(new ProviderError('unavailable', true, 'down'));
    fakeLlm.enqueueError(new ProviderError('unavailable', true, 'down'));

    const res = await sendTurn(player, 'jonah', { text: 'Where were you?', mode: 'TEXT' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as TurnResponse;
    expect(body.fallback).toBe(true);

    const jonah = case001.characters.find((c) => c.id === 'jonah')!;
    expect(jonah.fallbackLines).toContain(body.dialogue);

    const msgs = await prisma.characterMessage.findMany({
      where: { sessionId: player.sessionId, characterId: 'jonah' },
    });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]?.role).toBe('USER');

    const events = await prisma.gameEvent.findMany({
      where: { sessionId: player.sessionId, type: 'turn.fallback' },
    });
    expect(events).toHaveLength(1);
  });

  it('repairs once on guardrail failure and falls back to mara.fallbackLines after second failure', async () => {
    const player = await startSession();
    fakeLlm.enqueue(validTurn('I killed him in the Echo Room.'));
    fakeLlm.enqueue(validTurn('I killed Silas myself.'));

    const res = await sendTurn(player, 'mara', { text: 'Tell me the truth.', mode: 'TEXT' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as TurnResponse;
    expect(body.fallback).toBe(true);
    const mara = case001.characters.find((c) => c.id === 'mara')!;
    expect(mara.fallbackLines).toContain(body.dialogue);
    expect(fakeLlm.requests[1]?.system).toContain('confession');

    const msgs = await prisma.characterMessage.findMany({
      where: { sessionId: player.sessionId, characterId: 'mara', role: 'CHARACTER' },
    });
    expect(msgs).toHaveLength(0);
  });

  it('repairs successfully when second attempt passes guardrail', async () => {
    const player = await startSession();
    fakeLlm.enqueue(validTurn('I killed him.'));
    fakeLlm.enqueue(validTurn('I was in the archive restoring a tape.'));

    const res = await sendTurn(player, 'mara', { text: 'Where were you?', mode: 'TEXT' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as TurnResponse;
    expect(body.fallback).toBe(false);
    expect(body.dialogue).toBe('I was in the archive restoring a tape.');
  });

  it('enforces 30 turns per session (31st returns 429) and rejects ACCUSATION phase with INVALID_PHASE', async () => {
    const player = await startSession();
    for (let i = 0; i < 30; i++) {
      if (i > 0 && i % 3 === 0) clock = new Date(clock.getTime() + 11_000);
      fakeLlm.enqueue(validTurn(`Reply ${i}`));
      const r = await sendTurn(player, 'soren', { text: `Question ${i}`, mode: 'TEXT' });
      expect(r.status).toBe(200);
    }

    clock = new Date(clock.getTime() + 11_000);
    const over = await sendTurn(player, 'soren', { text: 'Question 30', mode: 'TEXT' });
    expect(over.status).toBe(429);
    expect(((await over.json()) as { error: { code: string } }).error.code).toBe('RATE_LIMITED');

    const player2 = await startSession();
    clock = new Date(clock.getTime() + 380_000);
    const late = await sendTurn(player2, 'soren', { text: 'Too late', mode: 'TEXT' });
    expect(late.status).toBe(409);
    expect(((await late.json()) as { error: { code: string } }).error.code).toBe('INVALID_PHASE');
  });

  it('rejects VOICE turn without valid transcriptToken and unknown character with INVALID_CHARACTER', async () => {
    const player = await startSession();

    const noToken = await sendTurn(player, 'soren', { text: 'Hello', mode: 'VOICE' });
    expect(noToken.status).toBe(400);
    expect(((await noToken.json()) as { error: { code: string } }).error.code).toBe('INVALID_REQUEST');

    const signed = signTranscriptToken(player.sessionId, 'Hello', TOKEN_SECRET, 120, clock);
    fakeLlm.enqueue(validTurn('Good evening, detective.'));
    const validVoice = await sendTurn(player, 'soren', {
      text: 'Hello',
      mode: 'VOICE',
      transcriptToken: signed.token,
    });
    expect(validVoice.status).toBe(200);

    const badChar = await sendTurn(player, 'ghost', { text: 'Hello', mode: 'TEXT' });
    expect(badChar.status).toBe(400);
    expect(((await badChar.json()) as { error: { code: string } }).error.code).toBe(
      'INVALID_CHARACTER',
    );

    const editedText = await sendTurn(player, 'soren', {
      text: 'Hello edited',
      mode: 'VOICE',
      transcriptToken: signed.token,
    });
    expect(editedText.status).toBe(400);
    expect(((await editedText.json()) as { error: { code: string } }).error.code).toBe(
      'INVALID_REQUEST',
    );
  });

  it('enforces 3/10s burst rate limit and accepts presentedClueIds directly on turn (D16)', async () => {
    const player = await startSession();
    fakeLlm.enqueue(validTurn('He died between 9:04 and 9:09.'));
    const r1 = await sendTurn(player, 'soren', { text: 'when did he die', mode: 'TEXT' });
    expect(r1.status).toBe(200);

    fakeLlm.enqueue(validTurn('I will check the log.'));
    const r2 = await sendTurn(player, 'jonah', {
      text: 'anything?',
      mode: 'TEXT',
      presentedClueIds: ['clue_medical_window'],
    });
    expect(r2.status).toBe(200);
    expect(((await r2.json()) as TurnResponse).newClues.map((c) => c.id)).toContain(
      'clue_access_log',
    );

    fakeLlm.enqueue(validTurn('Okay.'));
    const r3 = await sendTurn(player, 'evelyn', { text: 'Hello.', mode: 'TEXT' });
    expect(r3.status).toBe(200);

    const burst = await sendTurn(player, 'evelyn', { text: 'Again.', mode: 'TEXT' });
    expect(burst.status).toBe(429);
    expect(((await burst.json()) as { error: { code: string } }).error.code).toBe('RATE_LIMITED');
  });
});
