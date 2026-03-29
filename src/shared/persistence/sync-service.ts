/**
 * ARIA — Sync Service (Phase 4.4.2)
 *
 * Client-server sync with conflict resolution.
 * Rule: server wins for sediment (source of truth for accumulated experience),
 * client wins for UI state (compass, environment, pillars).
 */

import type { RestoredState } from '@/shared/persistence/session-persistence';

// ── Service ──────────────────────────────────────────────────────

export class SyncService {
  private baseUrl: string;

  constructor(baseUrl = '/api') {
    this.baseUrl = baseUrl;
  }

  /**
   * Push client state to the server for persistence.
   */
  async syncToServer(sessionId: string, state: RestoredState): Promise<void> {
    const response = await fetch(`${this.baseUrl}/sessions/${sessionId}/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        compass: state.compass,
        pillars: state.pillars,
        sediment: state.sediment,
        environment: state.environment,
        signals: state.signals,
        persisted_at: state.persisted_at,
      }),
    });

    if (!response.ok) {
      throw new Error(`Sync to server failed: ${response.status} ${response.statusText}`);
    }
  }

  /**
   * Pull latest state from the server.
   * Returns null if the server has no state for this session.
   */
  async syncFromServer(sessionId: string): Promise<RestoredState | null> {
    const response = await fetch(`${this.baseUrl}/sessions/${sessionId}/state`, {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(`Sync from server failed: ${response.status} ${response.statusText}`);
    }

    const data: RestoredState = await response.json();
    return data;
  }

  /**
   * Conflict resolution strategy:
   * - Sediment: server wins (accumulated experience is canonical)
   * - UI state (compass, pillars, environment): client wins (latest interaction)
   * - Signals: client wins (local queue is authoritative)
   * - Timestamp: use the most recent persisted_at
   */
  async resolveConflicts(
    clientState: RestoredState,
    serverState: RestoredState,
  ): Promise<RestoredState> {
    return {
      // Client wins: UI-driven state
      compass: clientState.compass,
      pillars: clientState.pillars,
      environment: clientState.environment,
      signals: clientState.signals,
      // Server wins: sediment is source of truth
      sediment: serverState.sediment,
      // Most recent timestamp
      persisted_at: Math.max(clientState.persisted_at, serverState.persisted_at),
    };
  }
}
