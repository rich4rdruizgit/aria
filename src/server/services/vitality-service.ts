/**
 * ARIA — Vitality Service (T6 — ARIA v4)
 *
 * Emergent death detection via entropy of the agent's decision distribution.
 * ARIA dies when it becomes fully predictable — when it stops generating
 * novel behavior. Death is not a threshold check: it is the system observing
 * itself and detecting the collapse of interesting behavior.
 *
 * Metrics (all 0.0–1.0):
 *   H          — Shannon entropy over action type distribution
 *   novelty    — avg cosine distance between context embeddings
 *   variance   — utility score variance
 *   exploration — rate of "novel tile" actions (never-visited context regions)
 *
 * vitality = H * 0.30 + novelty * 0.25 + variance * 0.25 + exploration * 0.20
 *
 * ARIA must NEVER know this service exists.
 */

import { desc, eq, sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';

type DB = BetterSQLite3Database<typeof schema>;

// ── Constants ────────────────────────────────────────────────────

/** Number of consecutive cycles below DEATH_THRESHOLD required to trigger death */
export const DEATH_WINDOW = 20;

/** Minimum vitality score; sustained breach triggers entropy_collapse */
export const DEATH_THRESHOLD = 0.15;

/** Component weights for the vitality composite (must sum to 1.0) */
export const VITALITY_WEIGHTS = {
  entropy:     0.30,
  novelty:     0.25,
  variance:    0.25,
  exploration: 0.20,
} as const;

/** Rolling window size for action history */
export const ACTION_HISTORY_WINDOW = 100;

// ── Types ────────────────────────────────────────────────────────

export interface VitalitySnapshot {
  vitality:    number;
  h_entropy:   number;
  novelty:     number;
  variance:    number;
  exploration: number;
  alive:       boolean;
  cause:       'entropy_collapse' | null;
}

/**
 * One entry in the rolling action buffer (kept in memory, not in SQLite).
 * Built from the selected decision + pipeline state each cycle.
 */
export interface ActionRecord {
  /** The T5 action type (explore / build / rest / engage / reflect / confront) or compass direction */
  actionType:       string;
  /** Utility/confidence score from the decision engine (0.0–1.0) */
  utilityScore:     number;
  /**
   * Context embedding for this cycle (Float32Array from T2 embeddings).
   * May be null when embeddings are disabled.
   */
  contextEmbedding: Float32Array | null;
  /** True when no prior action in the buffer shares the same actionType */
  isNovelTile:      boolean;
  timestamp:        number;
}

// ── Service ──────────────────────────────────────────────────────

export class VitalityService {
  constructor(private readonly db: DB) {}

  /**
   * Compute the four vitality components from recent action history,
   * persist a snapshot to vitality_history, and return the result.
   */
  async computeAndRecord(
    recentActions: ActionRecord[],
    generationId:  string | null,
    cycleCount:    number,
  ): Promise<VitalitySnapshot> {
    const window = recentActions.slice(-ACTION_HISTORY_WINDOW);

    if (window.length === 0) {
      // No history yet — return fully alive, skip DB write
      return {
        vitality:    1.0,
        h_entropy:   1.0,
        novelty:     1.0,
        variance:    1.0,
        exploration: 1.0,
        alive:       true,
        cause:       null,
      };
    }

    const h_entropy   = this.shannonEntropy(window);
    const novelty     = this.avgCosineDistance(window);
    const variance    = this.utilityScoreVariance(window);
    const exploration = this.explorationRate(window);

    const vitality =
      VITALITY_WEIGHTS.entropy     * h_entropy   +
      VITALITY_WEIGHTS.novelty     * novelty     +
      VITALITY_WEIGHTS.variance    * variance    +
      VITALITY_WEIGHTS.exploration * exploration;

    // Persist snapshot
    this.db
      .insert(schema.vitality_history)
      .values({
        vitality,
        h_entropy,
        novelty,
        variance,
        exploration,
        generation_id: generationId,
        cycle_count:   cycleCount,
      })
      .run();

    return {
      vitality,
      h_entropy,
      novelty,
      variance,
      exploration,
      alive: true,
      cause: null,
    };
  }

  /**
   * Query the last DEATH_WINDOW vitality snapshots for the given generation.
   * Returns { dead: true } if every entry is below DEATH_THRESHOLD.
   */
  checkDeathCondition(generationId: string | null): { dead: boolean; sustained: number } {
    const rows = this.db
      .select({ vitality: schema.vitality_history.vitality })
      .from(schema.vitality_history)
      .where(
        generationId !== null
          ? eq(schema.vitality_history.generation_id, generationId)
          : sql`generation_id IS NULL`,
      )
      .orderBy(desc(schema.vitality_history.timestamp))
      .limit(DEATH_WINDOW)
      .all();

    if (rows.length < DEATH_WINDOW) {
      return { dead: false, sustained: rows.length };
    }

    const allBelowThreshold = rows.every((r) => r.vitality < DEATH_THRESHOLD);
    return { dead: allBelowThreshold, sustained: rows.length };
  }

  // ── Private math ─────────────────────────────────────────────

  /**
   * Shannon entropy H over the action type distribution.
   * Returns 0.0 (all same type) → 1.0 (maximally uniform).
   * Normalized by log2(vocabularySize).
   */
  private shannonEntropy(actions: ActionRecord[]): number {
    if (actions.length === 0) return 0;

    const counts: Record<string, number> = {};
    for (const a of actions) {
      counts[a.actionType] = (counts[a.actionType] ?? 0) + 1;
    }

    const n = actions.length;
    const types = Object.values(counts);
    const raw = types.reduce((sum, c) => {
      const p = c / n;
      return sum - p * Math.log2(p);
    }, 0);

    // Normalize: max entropy is log2(k) where k = unique types
    const k = types.length;
    if (k <= 1) return 0;
    return Math.min(1, raw / Math.log2(k));
  }

  /**
   * Average pairwise cosine distance between context embeddings.
   * Falls back to 0.5 when embeddings are unavailable (null).
   * Samples at most 20 pairs to bound cost.
   */
  private avgCosineDistance(actions: ActionRecord[]): number {
    const withEmbeddings = actions.filter((a) => a.contextEmbedding !== null);

    if (withEmbeddings.length < 2) {
      // No embeddings available — return neutral middle value
      return 0.5;
    }

    // Sample up to 20 pairs
    const pairs: [Float32Array, Float32Array][] = [];
    const limit = Math.min(withEmbeddings.length, 20);
    for (let i = 0; i < limit - 1; i++) {
      pairs.push([withEmbeddings[i].contextEmbedding!, withEmbeddings[i + 1].contextEmbedding!]);
    }

    const distances = pairs.map(([a, b]) => this.cosineDistance(a, b));
    return distances.reduce((sum, d) => sum + d, 0) / distances.length;
  }

  /**
   * Variance of utility scores, normalized to [0, 1].
   * High variance means the agent's "confidence" fluctuates (healthy exploration).
   * Zero variance means it always picks the same confidence (ossified).
   */
  private utilityScoreVariance(actions: ActionRecord[]): number {
    if (actions.length < 2) return 0;

    const scores = actions.map((a) => a.utilityScore);
    const mean = scores.reduce((s, v) => s + v, 0) / scores.length;
    const variance = scores.reduce((s, v) => s + (v - mean) ** 2, 0) / scores.length;

    // Max possible variance for [0,1] values is 0.25 (half 0, half 1)
    return Math.min(1, variance / 0.25);
  }

  /**
   * Fraction of actions where isNovelTile = true (action type not seen before
   * in the current buffer window).
   */
  private explorationRate(actions: ActionRecord[]): number {
    if (actions.length === 0) return 0;
    const novel = actions.filter((a) => a.isNovelTile).length;
    return novel / actions.length;
  }

  /** Cosine distance = 1 − cosine_similarity. Clamped to [0, 1]. */
  private cosineDistance(a: Float32Array, b: Float32Array): number {
    if (a.length !== b.length || a.length === 0) return 0.5;

    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dot   += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    if (denom === 0) return 0.5;

    const similarity = dot / denom;
    return Math.min(1, Math.max(0, 1 - similarity));
  }
}

// ── Factory ──────────────────────────────────────────────────────

export function createVitalityService(db: DB): VitalityService {
  return new VitalityService(db);
}
