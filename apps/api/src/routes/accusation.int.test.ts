import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AccusationResponse,
  CaseReport,
  CharacterTurn,
  ConversationMessage,
  SessionState,
} from '@dead-air/shared';
import { createApp, type AppDeps } from '../app';
import { loadConfig } from '../config/env';
import type { PrismaClient } from '../db/client';
import { createLogger } from '../logger';
import { case001 } from '../scenarios/case-001';
import { CleanupService } from '../services/game/cleanup-service';
import { EventBus } from '../services/infra/event-bus';
import { MemoryKv } from '../services/infra/kv';
import { FakeLlm } from '../test/fakes';
import { resetTestDb } from '../test/setup-db';

const ORIGIN = 'http://localhost:3000';
const T0 = new Date('2026-03-01T12:00:00Z');

const validTurn = (dialogue: string): CharacterTurn => ({
  dialogue,
  emotion: 'calm',
  delivery: 'measured',
  assertedFactIds: [],
  candidateClueIds: [],
  disclosureIds: [],
  memoryUpdate: { learnedClaims: [], emotionalShift: 0, currentStance: 'guarded' },
});

let prisma: PrismaClient;
let clock: Date;
let bus: EventBus;
let fakeLlm: FakeLlm;
let app: ReturnType<typeof createApp>;

function buildApp() {
  const config = loadConfig({
    DATABASE_URL: 'postgres://x',
    SESSION_TOKEN_SECRET: 'token-secret-for-tests-32chars-min',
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
  return { app: createApp(deps), config };
}

beforeEach(async () => {
  prisma = await resetTestDb();
  clock = new Date(T0);
  bus = new EventBus();
  fakeLlm = new FakeLlm();
  app = buildApp().app;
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

async function createAndStart(ip = '10.0.0.1'): Promise<Player> {
  const createRes = await app.request('/v1/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': ip },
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

async function accuse(player: Player, suspectId: string) {
  return app.request(`/v1/sessions/${player.sessionId}/accusation`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ORIGIN,
      cookie: player.cookie,
      'x-csrf-token': player.csrf,
    },
    body: JSON.stringify({ suspectId }),
  });
}

describe('accusation, reveal, transcripts, expiry, cleanup (integration)', () => {
  it('accusing mara returns correct:true, CASE_CLOSED, and PRD reveal sections', async () => {
    const player = await createAndStart();
    fakeLlm.enqueue(validTurn('He died between 9:04 and 9:09.'));
    await app.request(`/v1/sessions/${player.sessionId}/characters/soren/turns`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        cookie: player.cookie,
        'x-csrf-token': player.csrf,
      },
      body: JSON.stringify({ text: 'when did he die', mode: 'TEXT' }),
    });

    clock = new Date(T0.getTime() + 120_000);
    const res = await accuse(player, 'mara');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AccusationResponse;
    expect(body.correct).toBe(true);
    expect(body.selectedSuspectId).toBe('mara');
    expect(body.phase).toBe('REVEAL');
    expect(body.result).toBe('CASE_CLOSED');
    expect(body.reveal.sections).toEqual(case001.solution.revealCorrect);
    expect(body.report.cluesFound).toBe(1);
    expect(body.report.suspectsQuestioned).toBe(1);
    expect(body.report.durationSeconds).toBe(120);

    const completeRes = await app.request(`/v1/sessions/${player.sessionId}/complete`, {
      method: 'POST',
      headers: { origin: ORIGIN, cookie: player.cookie, 'x-csrf-token': player.csrf },
    });
    expect(completeRes.status).toBe(200);
    const report = (await completeRes.json()) as CaseReport;
    expect(report.outcome).toBe('CASE_CLOSED');
  });

  it('Promise.all of two accusations stores exactly one and returns identical bodies', async () => {
    const player = await createAndStart();
    const [r1, r2] = await Promise.all([accuse(player, 'mara'), accuse(player, 'jonah')]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const b1 = (await r1.json()) as AccusationResponse;
    const b2 = (await r2.json()) as AccusationResponse;
    expect(b1).toEqual(b2);

    const row = await prisma.gameSession.findUnique({ where: { id: player.sessionId } });
    expect(['mara', 'jonah']).toContain(row?.accusedSuspectId);
    expect(b1.selectedSuspectId).toBe(row?.accusedSuspectId);
  });

  it('returns expired result when accusing after deadline', async () => {
    const player = await createAndStart();
    clock = new Date(T0.getTime() + 406_000);
    const res = await accuse(player, 'mara');
    expect(res.status).toBe(200);
    const body = (await res.json()) as AccusationResponse;
    expect(body.selectedSuspectId).toBeNull();
    expect(body.correct).toBe(false);
    expect(body.result).toBe('CASE_UNSOLVED');
    expect(body.phase).toBe('EXPIRED');
    expect(body.reveal.sections).toEqual(case001.solution.revealIncorrect);
  });

  it('blocks transcripts and reveal during INTERROGATION and unlocks both after accusation', async () => {
    const player = await createAndStart();
    fakeLlm.enqueue(validTurn('I was in the study.'));
    await app.request(`/v1/sessions/${player.sessionId}/characters/soren/turns`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        cookie: player.cookie,
        'x-csrf-token': player.csrf,
      },
      body: JSON.stringify({ text: 'Where were you?', mode: 'TEXT' }),
    });

    const tBefore = await app.request(`/v1/sessions/${player.sessionId}/transcripts`, {
      headers: { cookie: player.cookie },
    });
    expect(tBefore.status).toBe(409);
    expect(((await tBefore.json()) as { error: { code: string } }).error.code).toBe('INVALID_PHASE');

    const rBefore = await app.request(`/v1/sessions/${player.sessionId}/reveal`, {
      headers: { cookie: player.cookie },
    });
    expect(rBefore.status).toBe(409);
    const rBeforeText = await rBefore.text();
    expect(JSON.parse(rBeforeText).error.code).toBe('INVALID_PHASE');
    expect(rBeforeText.toLowerCase()).not.toContain('mara');

    await accuse(player, 'soren');

    const tAfter = await app.request(`/v1/sessions/${player.sessionId}/transcripts`, {
      headers: { cookie: player.cookie },
    });
    expect(tAfter.status).toBe(200);
    const transcripts = (await tAfter.json()) as Record<string, ConversationMessage[]>;
    expect(transcripts.soren?.map((m) => m.content)).toEqual([
      'Where were you?',
      'I was in the study.',
    ]);
    expect(transcripts.mara).toEqual([]);

    const rAfter = await app.request(`/v1/sessions/${player.sessionId}/reveal`, {
      headers: { cookie: player.cookie },
    });
    expect(rAfter.status).toBe(200);
    const reveal = (await rAfter.json()) as AccusationResponse;
    expect(reveal.selectedSuspectId).toBe('soren');
    expect(reveal.correct).toBe(false);
  });

  it('cleanup deletes sessions older than 24h, keeps 1h-old ones, and abandons briefings older than 900s', async () => {
    const oldCreated = new Date(T0.getTime() - 25 * 3_600_000);
    clock = oldCreated;
    const oldSession = await createAndStart('10.0.0.2');

    clock = new Date(T0.getTime() - 1_000_000);
    const staleBriefingRes = await app.request('/v1/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '10.0.0.3' },
      body: JSON.stringify({ scenarioId: 'dead-air-case-001', mode: 'TEXT', locale: 'en' }),
    });
    const { sessionId: staleBriefingId } = (await staleBriefingRes.json()) as { sessionId: string };

    clock = new Date(T0.getTime() - 3_600_000);
    const recentSession = await createAndStart('10.0.0.4');

    clock = new Date(T0);
    const cleanup = new CleanupService({ prisma, config: buildApp().config });
    const result = await cleanup.run(clock);
    expect(result.deleted).toBe(1);
    expect(result.abandoned).toBe(1);

    expect(await prisma.gameSession.findUnique({ where: { id: oldSession.sessionId } })).toBeNull();
    expect(await prisma.gameSession.findUnique({ where: { id: recentSession.sessionId } })).not.toBeNull();
    const stale = await prisma.gameSession.findUnique({ where: { id: staleBriefingId } });
    expect(stale?.status).toBe('ABANDONED');
  });

  it('persists an in-flight turn submitted before deadline that resolves after T+405, then next state is EXPIRED', async () => {
    const player = await createAndStart();
    // Enter during EVIDENCE_REVIEW (T+374); LLM call takes until after T+405.
    clock = new Date(T0.getTime() + 374_000);
    fakeLlm.enqueue(validTurn('I have nothing to hide.'));
    const origGenerate = fakeLlm.generateCharacterTurn.bind(fakeLlm);
    fakeLlm.generateCharacterTurn = async (req) => {
      clock = new Date(T0.getTime() + 406_000);
      return origGenerate(req);
    };

    const turnRes = await app.request(`/v1/sessions/${player.sessionId}/characters/soren/turns`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        cookie: player.cookie,
        'x-csrf-token': player.csrf,
      },
      body: JSON.stringify({ text: 'Final question', mode: 'TEXT' }),
    });
    expect(turnRes.status).toBe(200);

    const stateRes = await app.request(`/v1/sessions/${player.sessionId}/state`, {
      headers: { cookie: player.cookie },
    });
    const state = (await stateRes.json()) as SessionState;
    expect(state.phase).toBe('EXPIRED');

    const msgs = await prisma.characterMessage.findMany({
      where: { sessionId: player.sessionId, characterId: 'soren' },
    });
    expect(msgs).toHaveLength(2);
  });
});
