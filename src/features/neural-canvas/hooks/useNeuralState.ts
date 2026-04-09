/**
 * ARIA — useNeuralState hook
 *
 * Polls GET /api/neural-state every second and returns the latest
 * NeuralCanvasProps for the visualization.
 *
 * Graceful degradation:
 * - 404 / 503 → returns null without spamming the console
 * - Network errors → silently swallowed, last good state preserved
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient, ApiError } from '@/shared/api/client';
import type { NeuralCanvasProps, NeuralStateResponse } from '../types/neural.types';

// ── Constants ─────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 1_000;

// ── Return shape ──────────────────────────────────────────────────

export interface UseNeuralStateReturn {
  data: NeuralCanvasProps | null;
  loading: boolean;
  error: string | null;
}

// ── Hook ──────────────────────────────────────────────────────────

export function useNeuralState(): UseNeuralStateReturn {
  const [data, setData] = useState<NeuralCanvasProps | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Track whether the endpoint is permanently unavailable (404/503) */
  const unavailableRef = useRef(false);

  // ── Fetch ─────────────────────────────────────────────────────

  const fetchState = useCallback(async () => {
    // Skip polling if we already know the endpoint is unavailable
    if (unavailableRef.current) return;

    try {
      const res = await apiClient.get<NeuralStateResponse>('/api/neural-state');

      setData({
        consciousnessScore: res.consciousnessScore,
        sedimentLayers: res.sedimentLayers,
        compassValue: res.compassValue,
        generation: res.generation,
        worldActivity: res.worldActivity,
        isProcessing: res.isProcessing,
        biologicalAge: res.biologicalAge,
        vitality: res.vitality ?? undefined,
      });

      setError(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404 || err.status === 503) {
          // Endpoint not available — stop polling quietly
          unavailableRef.current = true;
          setData(null);
          return;
        }
        setError(`API error ${err.status}`);
      }
      // Network / parse errors: silently degrade, preserve last good state
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Mount: initial fetch + interval ──────────────────────────

  useEffect(() => {
    fetchState();

    const interval = setInterval(fetchState, POLL_INTERVAL_MS);

    return () => {
      clearInterval(interval);
    };
  }, [fetchState]);

  return { data, loading, error };
}
