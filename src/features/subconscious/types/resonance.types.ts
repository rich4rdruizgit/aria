/**
 * ARIA — Resonance types (RES-01 → RES-08)
 *
 * Resonance is how subconscious patterns activate in response to stimuli.
 * The dynamic threshold prevents both over-triggering and under-triggering.
 */

import type { Timestamp } from '@/types/common';

export type ResonanceDimension = 'thematic' | 'temporal' | 'affective';
export type ResonanceTrigger = 'user_message' | 'silence' | 'session_event' | 'time_passage';

export interface ResonancePattern {
  id: string;
  source: 'groove' | 'mark' | 'disposition';
  content: string;
  activation_threshold: number; // 0.0 - 1.0
  last_activated: Timestamp;
  activation_count: number;
}

export interface ResonanceScore {
  pattern_id: string;
  score: number; // 0.0 - 1.0
  dimension: ResonanceDimension;
}

export interface ResonanceEvent {
  id: string;
  trigger: ResonanceTrigger;
  trigger_content: string;
  matched_patterns: ResonanceScore[];
  strongest_match: ResonanceScore | null;
  above_threshold: boolean;
  timestamp: Timestamp;
}

export interface ResonanceConfig {
  threshold_floor: number; // 0.15 (RES-03)
  threshold_ceiling: number; // 0.85 (RES-03)
  refractory_period_ms: number; // 15000 (RES-08)
  refractory_bonus: number; // 0.2 (RES-08)
  consecutive_window_ms: number; // 30000 (RES-08)
  computation_budget_ms: number; // 200 (RES-05)
}

export const DEFAULT_RESONANCE_CONFIG: ResonanceConfig = {
  threshold_floor: 0.15,
  threshold_ceiling: 0.85,
  refractory_period_ms: 15_000,
  refractory_bonus: 0.2,
  consecutive_window_ms: 30_000,
  computation_budget_ms: 200,
};
