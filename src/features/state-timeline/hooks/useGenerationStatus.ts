/**
 * ARIA — useGenerationStatus hook
 *
 * Fetches current generation status from the genealogy API and
 * manages death event notifications from chat responses.
 *
 * Gracefully degrades when:
 * - Lifecycle feature is disabled (API returns 404)
 * - Genealogy API is not yet available (Phase 6 pending)
 * - Server is unreachable
 *
 * When lifecycle is unavailable, all fields return null and
 * the timeline renders without generation info.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient, ApiError } from '@/shared/api/client';
import { eventBus } from '@/shared/events/event-bus';
import type { DeathEvent, DeathCause, LifecycleMetrics } from '@/features/lifecycle/types/lifecycle.types';
import type {
  TimelineGenerationStatus,
  GenealogyTree,
  GenerationSummary,
  DeathNotification,
} from '../types/timeline.types';

// ── API response types (match genealogy-routes contract) ────────

interface GenealogyCurrentResponse {
  status: {
    generation: {
      id: string;
      number: number;
      born_at: number;
      died_at: number | null;
      cause_of_death: DeathCause | null;
      biological_age_at_death: number | null;
      inherited_traits: unknown;
      mutation_log: unknown[];
    };
    current_metrics: LifecycleMetrics;
    death_proximity: Record<DeathCause, number>;
    session_count: number;
  } | null;
}

interface GenealogyTreeResponse {
  tree: Array<{
    id: string;
    number: number;
    born_at: number;
    died_at: number | null;
    cause_of_death: DeathCause | null;
    biological_age_at_death: number | null;
    inherited_traits: { dispositions?: unknown[] } | null;
    mutation_log: unknown[];
  }>;
}

// ── Constants ───────────────────────────────────────────────────

const SENESCENCE_THRESHOLD = 0.85;
const DEATH_NOTIFICATION_DURATION_MS = 12_000;
const POLL_INTERVAL_MS = 30_000; // Refresh generation status every 30s

// ── Hook ────────────────────────────────────────────────────────

export interface UseGenerationStatusReturn {
  /** Current generation status, null if lifecycle disabled or unavailable */
  status: TimelineGenerationStatus | null;
  /** Full genealogy tree, null if unavailable */
  genealogy: GenealogyTree | null;
  /** Active death notification (auto-dismisses) */
  deathNotification: DeathNotification | null;
  /** Whether lifecycle feature is available */
  lifecycleAvailable: boolean;
  /** Notify the hook about a death event from a chat response */
  handleDeathEvent: (event: DeathEvent, newGenNumber: number) => void;
  /** Manually refresh generation data */
  refresh: () => void;
}

export function useGenerationStatus(): UseGenerationStatusReturn {
  const [status, setStatus] = useState<TimelineGenerationStatus | null>(null);
  const [genealogy, setGenealogy] = useState<GenealogyTree | null>(null);
  const [deathNotification, setDeathNotification] = useState<DeathNotification | null>(null);
  const [lifecycleAvailable, setLifecycleAvailable] = useState(false);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch current generation status ───────────────────────────

  const fetchStatus = useCallback(async () => {
    try {
      const res = await apiClient.get<GenealogyCurrentResponse>('/api/genealogy/current');
      if (res.status) {
        const gen = res.status;
        setStatus({
          generation_number: gen.generation.number,
          born_at: gen.generation.born_at,
          chronological_age_ms: Date.now() - gen.generation.born_at,
          biological_age: gen.current_metrics.biological_age,
          is_senescent: gen.current_metrics.biological_age >= SENESCENCE_THRESHOLD,
          metrics: gen.current_metrics,
          death_proximity: gen.death_proximity,
        });
        setLifecycleAvailable(true);
      } else {
        setStatus(null);
        setLifecycleAvailable(false);
      }
    } catch (err) {
      // 404 = lifecycle disabled or genealogy API not deployed yet
      if (err instanceof ApiError && (err.status === 404 || err.status === 503)) {
        setLifecycleAvailable(false);
        setStatus(null);
      }
      // Other errors: silently degrade — don't spam the console
    }
  }, []);

  // ── Fetch genealogy tree ──────────────────────────────────────

  const fetchGenealogy = useCallback(async () => {
    try {
      const res = await apiClient.get<GenealogyTreeResponse>('/api/genealogy/tree');
      const generations: GenerationSummary[] = res.tree.map((g) => ({
        id: g.id as any,
        number: g.number,
        born_at: g.born_at,
        died_at: g.died_at,
        cause_of_death: g.cause_of_death,
        biological_age_at_death: g.biological_age_at_death,
        trait_count: Array.isArray(g.inherited_traits?.dispositions)
          ? g.inherited_traits.dispositions.length
          : 0,
      }));

      const alive = generations.find((g) => g.died_at === null);
      setGenealogy({
        generations,
        current_id: alive?.id ?? null,
      });
    } catch {
      // Silently degrade — genealogy is optional UI enhancement
    }
  }, []);

  // ── Combined refresh ──────────────────────────────────────────

  const refresh = useCallback(() => {
    fetchStatus();
    fetchGenealogy();
  }, [fetchStatus, fetchGenealogy]);

  // ── Initial fetch + polling ───────────────────────────────────

  useEffect(() => {
    refresh();
    const interval = setInterval(fetchStatus, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [refresh, fetchStatus]);

  // ── Death event handler ───────────────────────────────────────

  const handleDeathEvent = useCallback(
    (event: DeathEvent, newGenNumber: number) => {
      // Show death notification
      const notification: DeathNotification = {
        event,
        new_generation_number: newGenNumber,
        dismiss_at: Date.now() + DEATH_NOTIFICATION_DURATION_MS,
      };
      setDeathNotification(notification);

      // Auto-dismiss after duration
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = setTimeout(() => {
        setDeathNotification(null);
        dismissTimerRef.current = null;
      }, DEATH_NOTIFICATION_DURATION_MS);

      // Refresh to get new generation data
      setTimeout(refresh, 1_000);
    },
    [refresh],
  );

  // ── Listen for death events on the event bus ───────────────────

  useEffect(() => {
    const unsub = eventBus.on('lifecycle:death_detected', (event) => {
      // Infer new gen number: current gen + 1
      const currentGen = status?.generation_number ?? 0;
      handleDeathEvent(
        {
          generation_id: event.payload.generation_id as any,
          cause: event.payload.cause as DeathCause,
          biological_age: event.payload.biological_age,
          conditions: [],
          timestamp: event.timestamp,
        },
        currentGen + 1,
      );
    });
    return unsub;
  }, [status?.generation_number, handleDeathEvent]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  return {
    status,
    genealogy,
    deathNotification,
    lifecycleAvailable,
    handleDeathEvent,
    refresh,
  };
}
