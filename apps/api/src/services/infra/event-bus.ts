import type { SessionEvent } from '@dead-air/shared';

type Listener = (e: SessionEvent) => void;

/** In-process pub/sub keyed by session id. A throwing listener never blocks the others. */
export class EventBus {
  private readonly listeners = new Map<string, Set<Listener>>();

  publish(sessionId: string, e: SessionEvent): void {
    const set = this.listeners.get(sessionId);
    if (!set) return;
    for (const cb of [...set]) {
      try {
        cb(e);
      } catch {
        // Subscriber failures are isolated from the publisher and other subscribers.
      }
    }
  }

  subscribe(sessionId: string, cb: Listener): () => void {
    let set = this.listeners.get(sessionId);
    if (!set) {
      set = new Set();
      this.listeners.set(sessionId, set);
    }
    // Wrap so the same callback subscribed twice gets independent subscriptions.
    const entry: Listener = (e) => cb(e);
    set.add(entry);
    return () => {
      const current = this.listeners.get(sessionId);
      if (!current) return;
      current.delete(entry);
      if (current.size === 0) this.listeners.delete(sessionId);
    };
  }

  listenerCount(sessionId: string): number {
    return this.listeners.get(sessionId)?.size ?? 0;
  }
}
