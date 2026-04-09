/**
 * ARIA — Implicit Compass Bias types (T1 — ARIA v4)
 *
 * The bias field captures learned preferences over compass actions,
 * derived from past interaction outcomes weighted by recency and context
 * similarity. ARIA is never told this mechanism exists.
 */

export interface InteractionOutcome {
  id: number;
  timestamp: number;
  action_type: string;
  /** Serialized Float32Array, or null if embedding not yet computed */
  context_embedding: Float32Array | null;
  /** -1.0 = strongly negative, 1.0 = strongly positive */
  outcome_valence: number;
  /** 0.0 = negligible, 1.0 = maximal impact */
  outcome_magnitude: number;
  generation: number;
}

export interface ActionBiasResult {
  action_type: string;
  /** Weighted average valence: -1.0 to 1.0 */
  bias_score: number;
  /** How many similar interactions contributed to the bias */
  sample_count: number;
  /** Certainty of the estimate: 0.0 to 1.0, function of sample_count */
  confidence: number;
}

export interface CompassBiasField {
  biases: Record<string, ActionBiasResult>;
  /** Action type with the highest absolute bias_score, or null */
  dominant_action: string | null;
  /** Shannon entropy normalized over action distribution: 0.0 = monopoly, 1.0 = uniform */
  diversity_factor: number;
  /** true when fewer than COLD_START_THRESHOLD outcomes exist in the table */
  cold_start: boolean;
  computed_at: number;
}
