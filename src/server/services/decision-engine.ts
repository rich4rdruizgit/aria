/**
 * ARIA — Decision Engine (T5 — ARIA v4)
 *
 * Sub-symbolic action selection layer. Scores candidate actions using a
 * utility function composed of four components, then picks one via softmax
 * sampling. The LLM receives the already-selected action and only verbalizes
 * it — it is no longer the decision maker.
 *
 * If the decision engine is disabled (isDecisionEngineEnabled() === false),
 * the pipeline falls back to the current behavior unchanged.
 *
 * @module decision-engine
 */

import type { CompassBiasField } from '@/features/consciousness/types/compass-bias.types';

// ── Candidate action vocabulary ──────────────────────────────────

export interface CandidateAction {
  type: string;
  /** Normalized energy cost: 0.0 (free) to 1.0 (maximal) */
  energyCost: number;
  description: string;
}

export interface ScoredAction {
  action: CandidateAction;
  /** Final utility score after softmax (probability) */
  score: number;
  components: {
    bias: number;
    energy: number;
    novelty: number;
    environmental: number;
  };
  /** Raw pre-softmax utility */
  confidence: number;
}

export interface DecisionEngineState {
  contextEmbedding: Float32Array | null;
  /** 0.0–1.0. Derived from compass magnitude when not directly available. */
  currentEnergy: number;
  /** Last N action types selected, for novelty computation */
  recentActionTypes: string[];
  /** Terrain / biome string from environment state */
  currentBiome: string | null;
  biasField: CompassBiasField | null;
}

export const CANDIDATE_ACTIONS: CandidateAction[] = [
  { type: 'explore',  energyCost: 0.3, description: 'Moverse y observar el entorno' },
  { type: 'build',    energyCost: 0.6, description: 'Construir o modificar estructuras' },
  { type: 'rest',     energyCost: 0.0, description: 'Recuperar energía y procesar' },
  { type: 'engage',   energyCost: 0.4, description: 'Interactuar con el usuario o el entorno' },
  { type: 'reflect',  energyCost: 0.2, description: 'Introspección y síntesis interna' },
  { type: 'confront', energyCost: 0.5, description: 'Enfrentar tensiones o conflictos directamente' },
];

// ── Weights ──────────────────────────────────────────────────────

const W_BIAS         = 0.35;
const W_ENERGY       = 0.20;
const W_NOVELTY      = 0.25;
const W_ENVIRONMENTAL = 0.20;

/** Softmax temperature: higher = more uniform distribution */
const SOFTMAX_TEMPERATURE = 0.7;

/** How many recent actions to track for novelty */
const NOVELTY_WINDOW = 6;

// ── Environmental influence table ────────────────────────────────
// Maps terrain/biome strings to action affinities (0.0–1.0).
// Missing keys default to 0.5 (neutral).

const ENV_AFFINITY: Record<string, Partial<Record<string, number>>> = {
  open:    { explore: 0.8, engage: 0.7, build: 0.6, reflect: 0.4, rest: 0.3, confront: 0.5 },
  curious: { explore: 0.9, reflect: 0.7, engage: 0.6, build: 0.5, rest: 0.4, confront: 0.4 },
  guarded: { reflect: 0.8, rest: 0.6, confront: 0.5, engage: 0.4, explore: 0.3, build: 0.3 },
  hostile: { confront: 0.7, rest: 0.6, reflect: 0.5, engage: 0.3, explore: 0.2, build: 0.2 },
  unknown: { explore: 0.7, reflect: 0.6, rest: 0.5, engage: 0.5, build: 0.4, confront: 0.4 },
  // World biome types
  forest:  { explore: 0.8, reflect: 0.7, rest: 0.6, build: 0.5, engage: 0.4, confront: 0.3 },
  desert:  { rest: 0.7, reflect: 0.6, confront: 0.5, explore: 0.4, engage: 0.3, build: 0.3 },
  ocean:   { reflect: 0.8, rest: 0.7, explore: 0.6, engage: 0.5, build: 0.3, confront: 0.3 },
  plains:  { explore: 0.7, engage: 0.7, build: 0.6, reflect: 0.5, rest: 0.4, confront: 0.4 },
  mountain: { confront: 0.7, reflect: 0.7, explore: 0.5, rest: 0.5, engage: 0.4, build: 0.4 },
  swamp:   { reflect: 0.7, rest: 0.6, explore: 0.4, confront: 0.5, engage: 0.4, build: 0.3 },
  tundra:  { rest: 0.8, reflect: 0.6, confront: 0.5, explore: 0.4, engage: 0.3, build: 0.3 },
  volcanic: { confront: 0.8, explore: 0.5, reflect: 0.5, rest: 0.3, engage: 0.4, build: 0.4 },
};

// ── DecisionEngine ───────────────────────────────────────────────

export class DecisionEngine {
  /**
   * Score all candidate actions and select one via softmax sampling.
   * Returns the selected ScoredAction with probability as `score`.
   */
  selectAction(
    state: DecisionEngineState,
    candidates: CandidateAction[],
  ): ScoredAction {
    if (candidates.length === 0) {
      throw new Error('[DecisionEngine] candidates array must not be empty');
    }

    const rawScored: ScoredAction[] = candidates.map((action) => {
      const bias         = this.biasScore(action.type, state.biasField);
      const energy       = this.energyUtility(action.energyCost, state.currentEnergy);
      const novelty      = this.noveltyScore(action.type, state.recentActionTypes);
      const environmental = this.environmentalInfluence(action.type, state.currentBiome);

      const utility =
        bias         * W_BIAS +
        energy       * W_ENERGY +
        novelty      * W_NOVELTY +
        environmental * W_ENVIRONMENTAL;

      return {
        action,
        score: utility,       // overwritten by softmax below
        components: { bias, energy, novelty, environmental },
        confidence: utility,  // raw utility preserved here
      };
    });

    return this.softmaxSelect(rawScored, SOFTMAX_TEMPERATURE);
  }

  // ── Score components ──────────────────────────────────────────

  /**
   * Translate the bias field into a 0–1 affinity for this action type.
   * If cold start or action not present in field, returns 0.5 (neutral).
   */
  private biasScore(
    actionType: string,
    biasField: CompassBiasField | null,
  ): number {
    if (!biasField || biasField.cold_start) return 0.5;

    const entry = biasField.biases[actionType];
    if (!entry) return 0.5;

    // bias_score ∈ [-1, 1] → remap to [0, 1]
    return (entry.bias_score + 1) / 2;
  }

  /**
   * Energy utility: high cost is penalized when energy is low.
   * u(cost, energy) = 1 - cost * (1 - energy)
   */
  private energyUtility(cost: number, currentEnergy: number): number {
    return Math.max(0, 1 - cost * (1 - currentEnergy));
  }

  /**
   * Novelty: actions NOT in the recent window get score 1.0,
   * recently-repeated ones decay linearly with recency.
   * The most recent action scores 0.0 (strong suppression).
   */
  private noveltyScore(actionType: string, recentActions: string[]): number {
    const window = recentActions.slice(-NOVELTY_WINDOW);
    const lastIdx = window.lastIndexOf(actionType);

    if (lastIdx === -1) return 1.0;

    // Distance from end of window: 0 = most recent, NOVELTY_WINDOW-1 = oldest
    const distFromEnd = window.length - 1 - lastIdx;
    return distFromEnd / NOVELTY_WINDOW;
  }

  /**
   * Environmental influence: lookup affinity table for current biome/terrain.
   * Defaults to 0.5 if biome is null or not in table.
   */
  private environmentalInfluence(
    actionType: string,
    biome: string | null,
  ): number {
    if (!biome) return 0.5;

    const row = ENV_AFFINITY[biome.toLowerCase()];
    if (!row) return 0.5;

    return row[actionType] ?? 0.5;
  }

  /**
   * Softmax selection with temperature.
   * Overwrites each entry's `score` with the softmax probability.
   * Returns the sampled action.
   */
  private softmaxSelect(
    scored: ScoredAction[],
    temperature: number,
  ): ScoredAction {
    // Compute softmax probabilities
    const rawUtils = scored.map((s) => s.confidence);
    const maxUtil = Math.max(...rawUtils);

    const exps = rawUtils.map((u) => Math.exp((u - maxUtil) / temperature));
    const sumExp = exps.reduce((a, b) => a + b, 0);
    const probs = exps.map((e) => e / sumExp);

    // Assign probabilities
    const withProbs: ScoredAction[] = scored.map((s, i) => ({
      ...s,
      score: probs[i] ?? 0,
    }));

    // Sample
    const r = Math.random();
    let cumulative = 0;
    for (const entry of withProbs) {
      cumulative += entry.score;
      if (r <= cumulative) return entry;
    }

    // Fallback: return highest probability (should never reach here)
    return withProbs.reduce((best, curr) =>
      curr.score > best.score ? curr : best,
    );
  }
}

// ── Singleton ────────────────────────────────────────────────────

let _decisionEngine: DecisionEngine | null = null;

export function getDecisionEngine(): DecisionEngine {
  if (!_decisionEngine) {
    _decisionEngine = new DecisionEngine();
  }
  return _decisionEngine;
}
