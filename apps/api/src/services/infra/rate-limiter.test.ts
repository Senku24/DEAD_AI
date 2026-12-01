import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../middleware/errors.js';
import { rateLimitMiddleware } from '../../middleware/rate-limit.js';
import { createKv, MemoryKv } from './kv.js';
import { withLock } from './lock.js';
import { rateLimit } from './rate-limiter.js';

function fakeClock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

async function rejection(p: Promise<unknown>): Promise<unknown> {
  try {
    await p;
  } catch (e) {
    return e;
  }
  return undefined;
}

describe('MemoryKv', () => {
  it('expires keys and purges lazily', async () => {
    const clock = fakeClock();
    const kv = new MemoryKv(clock.now);
    await kv.set('a', '1', 5);
    expect(await kv.get('a')).toBe('1');
    clock.advance(5001);
    expect(await kv.get('a')).toBeNull();
  });

  it('sets TTL only on first increment (fixed window)', async () => {
    const clock = fakeClock();
    const kv = new MemoryKv(clock.now);
    expect(await kv.incrWithTtl('c', 10)).toBe(1);
    clock.advance(6000);
    expect(await kv.incrWithTtl('c', 10)).toBe(2);
    clock.advance(5000);
    expect(await kv.incrWithTtl('c', 10)).toBe(1);
  });

  it('setNx only succeeds when the key is absent or expired', async () => {
    const clock = fakeClock();
    const kv = new MemoryKv(clock.now);
    expect(await kv.setNx('l', 'x', 1000)).toBe(true);
    expect(await kv.setNx('l', 'y', 1000)).toBe(false);
    clock.advance(1001);
    expect(await kv.setNx('l', 'y', 1000)).toBe(true);
  });
});

describe('rateLimit', () => {
  it('throws RATE_LIMITED on the 4th call within the window (limit 3)', async () => {
    const clock = fakeClock();
    const kv = new MemoryKv(clock.now);
    for (let i = 0; i < 3; i++) await rateLimit(kv, 'k', 3, 10);
    const err = await rejection(rateLimit(kv, 'k', 3, 10));
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('RATE_LIMITED');
    expect((err as ApiError).status).toBe(429);
  });

  it('succeeds again after the window passes', async () => {
    const clock = fakeClock();
    const kv = new MemoryKv(clock.now);
    for (let i = 0; i < 3; i++) await rateLimit(kv, 'k', 3, 10);
    clock.advance(10_001);
    await expect(rateLimit(kv, 'k', 3, 10)).resolves.toBeUndefined();
  });
});

describe('withLock', () => {
  it('rejects a concurrent call on the same key and releases afterwards', async () => {
    const kv = new MemoryKv();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const first = withLock(kv, 'turn', 5000, async () => {
      await gate;
      return 'done';
    });
    const err = await rejection(withLock(kv, 'turn', 5000, async () => 'nope'));
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('RATE_LIMITED');
    expect((err as ApiError).message).toBe('turn in progress');
    release();
    expect(await first).toBe('done');
    await expect(withLock(kv, 'turn', 5000, async () => 'again')).resolves.toBe('again');
  });

  it('releases when fn throws', async () => {
    const kv = new MemoryKv();
    await expect(
      withLock(kv, 'turn', 5000, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(withLock(kv, 'turn', 5000, async () => 1)).resolves.toBe(1);
  });

  it('does not release a lock that expired and was taken by another holder', async () => {
    const clock = fakeClock();
    const kv = new MemoryKv(clock.now);
    await withLock(kv, 'turn', 1000, async () => {
      clock.advance(1500);
      expect(await kv.setNx('da-lock:turn', 'other', 5000)).toBe(true);
    });
    expect(await kv.get('da-lock:turn')).toBe('other');
  });
});

describe('createKv', () => {
  it('uses memory when no url is given', async () => {
    const kv = createKv(null);
    expect(await kv.healthy()).toBe(true);
    expect(await kv.incrWithTtl('x', 5)).toBe(1);
  });

  it('falls back to memory per call (logging once) when Redis is unreachable', async () => {
    const messages: string[] = [];
    const kv = createKv('redis://127.0.0.1:6390', { onFallback: (m) => messages.push(m) });
    expect(await kv.healthy()).toBe(false);
    expect(await kv.incrWithTtl('x', 5)).toBe(1);
    expect(await kv.incrWithTtl('x', 5)).toBe(2);
    await kv.set('s', 'v', 5);
    expect(await kv.get('s')).toBe('v');
    expect(await kv.setNx('l', 'a', 1000)).toBe(true);
    expect(await kv.setNx('l', 'b', 1000)).toBe(false);
    await kv.del('l');
    expect(await kv.setNx('l', 'b', 1000)).toBe(true);
    expect(messages).toHaveLength(1);
    await kv.close?.();
  });

  it('talks to a live Redis when reachable', async (ctx) => {
    const kv = createKv('redis://localhost:6379');
    if (!(await kv.healthy())) {
      await kv.close?.();
      ctx.skip();
      return;
    }
    const key = `test:${Math.random().toString(36).slice(2)}`;
    expect(await kv.incrWithTtl(key, 5)).toBe(1);
    expect(await kv.incrWithTtl(key, 5)).toBe(2);
    expect(await kv.setNx(`${key}:l`, 'tok', 1000)).toBe(true);
    expect(await kv.setNx(`${key}:l`, 'tok2', 1000)).toBe(false);
    expect(await kv.delIfEquals(`${key}:l`, 'wrong')).toBe(false);
    expect(await kv.delIfEquals(`${key}:l`, 'tok')).toBe(true);
    await kv.set(`${key}:s`, 'v', 5);
    expect(await kv.get(`${key}:s`)).toBe('v');
    await kv.del(`${key}:s`);
    expect(await kv.get(`${key}:s`)).toBeNull();
    await kv.del(key);
    await kv.close?.();
  });
});

describe('rateLimitMiddleware', () => {
  it('passes under the limit and throws ApiError RATE_LIMITED over it', async () => {
    const kv = new MemoryKv();
    const app = new Hono();
    app.onError((e, c) => c.json({ code: (e as ApiError).code }, (e as ApiError).status as 429));
    app.use('*', rateLimitMiddleware({ kv, key: () => 'ip', limit: 2, windowSec: 10 }));
    app.get('/', (c) => c.text('ok'));
    expect((await app.request('/')).status).toBe(200);
    expect((await app.request('/')).status).toBe(200);
    const res = await app.request('/');
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: 'RATE_LIMITED' });
  });
});
