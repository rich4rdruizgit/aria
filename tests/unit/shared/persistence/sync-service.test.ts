import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SyncService } from '@/shared/persistence/sync-service';
import type { RestoredState } from '@/shared/persistence/session-persistence';
import { createTimestamp } from '@/types/common';
import type { CompassState, PillarState } from '@/features/consciousness/types/compass.types';
import type { SedimentLayer } from '@/features/sediment/types/sediment.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';

function makeRestoredState(overrides: Partial<RestoredState> = {}): RestoredState {
  return {
    compass: {
      direction: 'curiosity',
      magnitude: 0.6,
      symbol: '->',
      pull: 'toward understanding',
      angle: 45,
      inertia: 0.3,
      coherence: 0.7,
      drift_rate: 2,
      last_calibration: createTimestamp(),
      history: [],
    },
    pillars: {
      self: { current: 0.6, baseline: 0.5, momentum: 0.1, last_judgment_impact: 0.05 },
      temporal: { current: 0.5, baseline: 0.5, momentum: 0, last_judgment_impact: 0 },
      consequences: { current: 0.4, baseline: 0.5, momentum: -0.1, last_judgment_impact: -0.05 },
      agency: { current: 0.7, baseline: 0.5, momentum: 0.2, last_judgment_impact: 0.1 },
    },
    sediment: {
      marks: [],
      grooves: [],
      dispositions: [],
      habits: [],
      depth: 5,
      last_updated: createTimestamp(),
    },
    environment: {
      presence: 'active',
      weather: 'warm',
      terrain: 'open',
      light: 'bright',
      last_event_timestamp: createTimestamp(),
      session_duration: 60_000,
      habitability_index: 0.8,
    },
    signals: [],
    persisted_at: Date.now(),
    ...overrides,
  };
}

describe('SyncService', () => {
  let syncService: SyncService;

  beforeEach(() => {
    syncService = new SyncService('/api');
    vi.restoreAllMocks();
  });

  describe('syncToServer', () => {
    it('sends PUT request with state payload', async () => {
      const mockFetch = vi.fn().mockResolvedValue({ ok: true });
      vi.stubGlobal('fetch', mockFetch);

      const state = makeRestoredState();
      await syncService.syncToServer('session-123', state);

      expect(mockFetch).toHaveBeenCalledOnce();
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/sessions/session-123/state',
        expect.objectContaining({
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    it('throws on non-OK response', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      });
      vi.stubGlobal('fetch', mockFetch);

      const state = makeRestoredState();
      await expect(syncService.syncToServer('session-123', state)).rejects.toThrow(
        'Sync to server failed: 500 Internal Server Error',
      );
    });
  });

  describe('syncFromServer', () => {
    it('returns state from server', async () => {
      const serverState = makeRestoredState();
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve(serverState),
      });
      vi.stubGlobal('fetch', mockFetch);

      const result = await syncService.syncFromServer('session-123');

      expect(result).toEqual(serverState);
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/sessions/session-123/state',
        expect.objectContaining({ method: 'GET' }),
      );
    });

    it('returns null on 404', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      });
      vi.stubGlobal('fetch', mockFetch);

      const result = await syncService.syncFromServer('session-123');
      expect(result).toBeNull();
    });

    it('throws on non-404 error', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
      });
      vi.stubGlobal('fetch', mockFetch);

      await expect(syncService.syncFromServer('session-123')).rejects.toThrow(
        'Sync from server failed: 503 Service Unavailable',
      );
    });
  });

  describe('resolveConflicts', () => {
    it('uses client state for compass, pillars, environment, signals', async () => {
      const clientState = makeRestoredState({
        compass: {
          ...makeRestoredState().compass,
          direction: 'client-direction',
        },
      });
      const serverState = makeRestoredState({
        compass: {
          ...makeRestoredState().compass,
          direction: 'server-direction',
        },
      });

      const resolved = await syncService.resolveConflicts(clientState, serverState);

      expect(resolved.compass.direction).toBe('client-direction');
      expect(resolved.pillars).toBe(clientState.pillars);
      expect(resolved.environment).toBe(clientState.environment);
      expect(resolved.signals).toBe(clientState.signals);
    });

    it('uses server state for sediment', async () => {
      const clientState = makeRestoredState({
        sediment: { ...makeRestoredState().sediment, depth: 10 },
      });
      const serverState = makeRestoredState({
        sediment: { ...makeRestoredState().sediment, depth: 20 },
      });

      const resolved = await syncService.resolveConflicts(clientState, serverState);

      expect(resolved.sediment.depth).toBe(20);
      expect(resolved.sediment).toBe(serverState.sediment);
    });

    it('uses most recent persisted_at', async () => {
      const clientState = makeRestoredState({ persisted_at: 1000 });
      const serverState = makeRestoredState({ persisted_at: 2000 });

      const resolved = await syncService.resolveConflicts(clientState, serverState);
      expect(resolved.persisted_at).toBe(2000);

      const resolved2 = await syncService.resolveConflicts(serverState, clientState);
      expect(resolved2.persisted_at).toBe(2000);
    });
  });
});
