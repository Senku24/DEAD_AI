import { describe, expect, it, vi } from 'vitest';
import type { SessionEvent } from '@dead-air/shared';
import { EventBus } from './event-bus';

const ev: SessionEvent = { type: 'phase.changed', phase: 'INTERROGATION' };

describe('EventBus', () => {
  it('delivers events only to subscribers of that session', () => {
    const bus = new EventBus();
    const a = vi.fn();
    const b = vi.fn();
    bus.subscribe('s1', a);
    bus.subscribe('s2', b);
    bus.publish('s1', ev);
    expect(a).toHaveBeenCalledWith(ev);
    expect(b).not.toHaveBeenCalled();
  });

  it('stops delivery after unsubscribe', () => {
    const bus = new EventBus();
    const a = vi.fn();
    const off = bus.subscribe('s1', a);
    off();
    bus.publish('s1', ev);
    expect(a).not.toHaveBeenCalled();
  });

  it('isolates a throwing subscriber', () => {
    const bus = new EventBus();
    const ok = vi.fn();
    bus.subscribe('s1', () => {
      throw new Error('boom');
    });
    bus.subscribe('s1', ok);
    expect(() => bus.publish('s1', ev)).not.toThrow();
    expect(ok).toHaveBeenCalledOnce();
  });
});
