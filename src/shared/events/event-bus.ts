/**
 * ARIA — Typed EventBus
 *
 * Central nervous system of the architecture. Every subsystem
 * communicates through this bus — no direct imports between features.
 */

import type { EventType, EventPayloadMap, BusEvent } from './event.types';
import { createTimestamp } from '@/types/common';

type Handler<T extends EventType = EventType> = (event: BusEvent<T>) => void;

class EventBus {
  private listeners = new Map<EventType, Set<Handler<never>>>();

  emit<T extends EventType>(type: T, payload: EventPayloadMap[T], source = 'unknown'): void {
    const event: BusEvent<T> = {
      type,
      payload,
      timestamp: createTimestamp(),
      source,
    };

    const handlers = this.listeners.get(type);
    if (!handlers) return;

    for (const handler of handlers) {
      try {
        (handler as Handler<T>)(event);
      } catch (err) {
        console.error(`[EventBus] Handler error for "${type}":`, err);
      }
    }
  }

  on<T extends EventType>(type: T, handler: (event: BusEvent<T>) => void): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }

    const handlers = this.listeners.get(type)!;
    handlers.add(handler as Handler<never>);

    return () => this.off(type, handler);
  }

  off<T extends EventType>(type: T, handler: (event: BusEvent<T>) => void): void {
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    handlers.delete(handler as Handler<never>);

    if (handlers.size === 0) {
      this.listeners.delete(type);
    }
  }

  once<T extends EventType>(type: T, handler: (event: BusEvent<T>) => void): () => void {
    const wrapper = (event: BusEvent<T>) => {
      this.off(type, wrapper);
      handler(event);
    };

    return this.on(type, wrapper);
  }

  /** Remove all listeners — useful for testing and teardown */
  clear(): void {
    this.listeners.clear();
  }
}

export const eventBus = new EventBus();
export { EventBus };
