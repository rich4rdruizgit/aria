/**
 * ARIA — Presence Service (ENV-02)
 *
 * Manages presence decay timers and reacts to user activity.
 * Listens for user:message events to reset presence to active.
 * Ticks presence every second (or on demand).
 */

import { eventBus } from '@/shared/events/event-bus';
import { useEnvironmentStore } from '@/features/environment/stores/environment-store';

const TICK_INTERVAL_MS = 1_000;

export class PresenceService {
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private unsubscribes: (() => void)[] = [];

  start(): void {
    // Listen for user messages → reset to active
    const unsubMessage = eventBus.on('user:message', () => {
      useEnvironmentStore.getState().updatePresence(true);
    });
    this.unsubscribes.push(unsubMessage);

    // Listen for user return after absence
    const unsubReturn = eventBus.on('user:return', () => {
      useEnvironmentStore.getState().updatePresence(true);
    });
    this.unsubscribes.push(unsubReturn);

    // Start periodic tick
    this.tickTimer = setInterval(() => {
      this.tick(TICK_INTERVAL_MS);
    }, TICK_INTERVAL_MS);
  }

  /** Tick presence decay by elapsed milliseconds */
  tick(elapsedMs: number): void {
    useEnvironmentStore.getState().tickPresence(elapsedMs);
  }

  stop(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }

    for (const unsub of this.unsubscribes) {
      unsub();
    }
    this.unsubscribes = [];
  }
}

export const presenceService = new PresenceService();
