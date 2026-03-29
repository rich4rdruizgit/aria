/**
 * ARIA — Session Persistence (Phase 4.4.1)
 *
 * Orchestrates saving and restoring all client state to IndexedDB.
 * This is the client-side persistence layer — separate from the
 * server-side SQLite persistence.
 */

import type { CompassState, PillarState } from '@/features/consciousness/types/compass.types';
import type { SedimentLayer } from '@/features/sediment/types/sediment.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';
import type { Signal } from '@/features/consciousness/types/signal.types';
import type { SessionId } from '@/types/common';
import { getStore, setStore, clearStore } from '@/shared/persistence/idb';

// ── Types ────────────────────────────────────────────────────────

export interface PersistableState {
  compass: CompassState;
  pillars: PillarState;
  sediment: SedimentLayer;
  environment: EnvironmentState;
  signals: Signal[];
}

export interface RestoredState extends PersistableState {
  persisted_at: number;
}

const PERSISTENCE_KEY = 'state';
const TIMESTAMP_KEY = 'persisted_at';
const SESSION_ID_KEY = 'session_id';

// ── Service ──────────────────────────────────────────────────────

export class SessionPersistence {
  /**
   * Save all state to IndexedDB on disconnect.
   * Each domain goes into its own object store.
   */
  async saveState(state: PersistableState): Promise<void> {
    const now = Date.now();

    await Promise.all([
      setStore('compass', { ...state.compass, [TIMESTAMP_KEY]: now }, PERSISTENCE_KEY),
      setStore('sediment', { ...state.sediment, [TIMESTAMP_KEY]: now }, PERSISTENCE_KEY),
      setStore('environment', { ...state.environment, [TIMESTAMP_KEY]: now }, PERSISTENCE_KEY),
      setStore('signals', { items: state.signals, [TIMESTAMP_KEY]: now }, PERSISTENCE_KEY),
      setStore('sessions', {
        pillars: state.pillars,
        [TIMESTAMP_KEY]: now,
      }, PERSISTENCE_KEY),
    ]);
  }

  /**
   * Restore all state from IndexedDB on reconnect.
   * Returns null if no state has been persisted.
   */
  async restoreState(): Promise<RestoredState | null> {
    const [compassRaw, sedimentRaw, environmentRaw, signalsRaw, sessionsRaw] =
      await Promise.all([
        getStore<Record<string, unknown>>('compass', PERSISTENCE_KEY),
        getStore<Record<string, unknown>>('sediment', PERSISTENCE_KEY),
        getStore<Record<string, unknown>>('environment', PERSISTENCE_KEY),
        getStore<Record<string, unknown>>('signals', PERSISTENCE_KEY),
        getStore<Record<string, unknown>>('sessions', PERSISTENCE_KEY),
      ]);

    // If any critical store is missing, we have no persisted state
    if (!compassRaw || !sedimentRaw || !environmentRaw || !sessionsRaw) {
      return null;
    }

    // Extract persisted_at from compass (arbitrary — all written at same time)
    const persisted_at = (compassRaw[TIMESTAMP_KEY] as number) ?? 0;

    // Strip internal timestamp keys before returning
    const compass = this.stripTimestampKey(compassRaw) as unknown as CompassState;
    const sediment = this.stripTimestampKey(sedimentRaw) as unknown as SedimentLayer;
    const environment = this.stripTimestampKey(environmentRaw) as unknown as EnvironmentState;
    const pillars = (sessionsRaw['pillars'] ?? {}) as PillarState;
    const signals = ((signalsRaw?.['items'] as Signal[]) ?? []) as Signal[];

    return {
      compass,
      pillars,
      sediment,
      environment,
      signals,
      persisted_at,
    };
  }

  /**
   * Persist the session ID so it can be reused on next page load.
   */
  async saveSessionId(sessionId: SessionId): Promise<void> {
    await setStore('sessions', sessionId, SESSION_ID_KEY);
  }

  /**
   * Retrieve the previously persisted session ID, if any.
   */
  async getSessionId(): Promise<SessionId | null> {
    const id = await getStore<SessionId>('sessions', SESSION_ID_KEY);
    return id ?? null;
  }

  /**
   * Clear all persisted state from IndexedDB.
   */
  async clearState(): Promise<void> {
    await Promise.all([
      clearStore('compass'),
      clearStore('sediment'),
      clearStore('environment'),
      clearStore('signals'),
      clearStore('sessions'),
    ]);
  }

  // ── Helpers ──────────────────────────────────────────────────

  private stripTimestampKey(obj: Record<string, unknown>): Record<string, unknown> {
    const copy = { ...obj };
    delete copy[TIMESTAMP_KEY];
    return copy;
  }
}
