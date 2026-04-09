/**
 * ARIA — Compass Bias Service (T1 — ARIA v4)
 *
 * Maintains a table of past interaction outcomes and derives an implicit bias
 * field over compass action types. The bias is injected as poetic prose into
 * the subconscious prompt — ARIA never knows the mechanism exists.
 *
 * @module compass-bias-service
 */

import { desc, sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';
import { embeddingService, EmbeddingService } from '@/server/services/embedding-service';
import { isEmbeddingsEnabled } from '@/shared/utils/feature-flags';
import type {
  ActionBiasResult,
  CompassBiasField,
} from '@/features/consciousness/types/compass-bias.types';

type DB = BetterSQLite3Database<typeof schema>;

// ── Constants ────────────────────────────────────────────────────

/** 14-day half-life for outcome decay */
export const BIAS_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;

/** Max similar outcomes to pull per action type */
export const BIAS_TOP_K = 30;

/** Table must have at least this many rows to compute a bias field */
export const COLD_START_THRESHOLD = 30;

/** If one action dominates this fraction of weight, dampen it */
export const DIVERSITY_DAMPING_THRESHOLD = 0.8;

/** Damping factor applied to a dominant action's bias */
export const DIVERSITY_DAMPING_FACTOR = 0.5;

// ── Internal row type ────────────────────────────────────────────

interface OutcomeRow {
  id: number;
  timestamp: number;
  action_type: string;
  context_embedding: Buffer | null;
  outcome_valence: number;
  outcome_magnitude: number;
  generation: number;
}

// ── CompassBiasService ───────────────────────────────────────────

export class CompassBiasService {
  constructor(private readonly db: DB) {}

  /**
   * Compute the full bias field for the given interaction context.
   * Returns a cold-start sentinel when not enough data exists.
   */
  async computeBiasField(currentContext: string): Promise<CompassBiasField> {
    const totalCount = this.getTotalCount();

    if (totalCount < COLD_START_THRESHOLD) {
      return {
        biases: {},
        dominant_action: null,
        diversity_factor: 1,
        cold_start: true,
        computed_at: Date.now(),
      };
    }

    const actionTypes = this.getDistinctActionTypes();

    let queryEmbedding: Float32Array | null = null;
    if (isEmbeddingsEnabled()) {
      try {
        queryEmbedding = await embeddingService.embed(currentContext);
      } catch {
        queryEmbedding = null;
      }
    }

    const biases: Record<string, ActionBiasResult> = {};
    for (const actionType of actionTypes) {
      const result = await this.computeActionBias(actionType, queryEmbedding, BIAS_TOP_K);
      biases[actionType] = result;
    }

    // Shannon entropy normalized
    const diversityFactor = this.computeDiversityFactor(biases);

    // Find dominant action by abs bias
    let dominantAction: string | null = null;
    let maxAbs = -1;
    for (const [action, result] of Object.entries(biases)) {
      const abs = Math.abs(result.bias_score);
      if (abs > maxAbs) {
        maxAbs = abs;
        dominantAction = action;
      }
    }

    // Diversity damping: if dominant action carries > 80% of total absolute weight, dampen it
    const totalAbs = Object.values(biases).reduce((s, r) => s + Math.abs(r.bias_score), 0);
    if (dominantAction && totalAbs > 0 && Math.abs(biases[dominantAction]!.bias_score) / totalAbs > DIVERSITY_DAMPING_THRESHOLD) {
      biases[dominantAction] = {
        ...biases[dominantAction]!,
        bias_score: biases[dominantAction]!.bias_score * DIVERSITY_DAMPING_FACTOR,
      };
    }

    return {
      biases,
      dominant_action: dominantAction,
      diversity_factor: diversityFactor,
      cold_start: false,
      computed_at: Date.now(),
    };
  }

  /**
   * Record the outcome of the current interaction.
   * INSERT is synchronous; embedding update is async via setImmediate.
   */
  async recordOutcome(opts: {
    actionType: string;
    userMessage: string;
    outcomeValence: number;
    outcomeMagnitude: number;
    generation: number;
  }): Promise<void> {
    const now = Date.now();

    // Synchronous INSERT — no embedding yet
    const result = this.db
      .insert(schema.interaction_outcomes)
      .values({
        timestamp: now,
        action_type: opts.actionType,
        context_embedding: null,
        outcome_valence: Math.max(-1, Math.min(1, opts.outcomeValence)),
        outcome_magnitude: Math.max(0, Math.min(1, opts.outcomeMagnitude)),
        generation: opts.generation,
      })
      .returning({ id: schema.interaction_outcomes.id })
      .get();

    if (!result) return;
    const insertedId = result.id;

    // Async embedding update — never blocks the pipeline
    if (isEmbeddingsEnabled()) {
      const userMessage = opts.userMessage;
      const db = this.db;
      setImmediate(async () => {
        try {
          const embedding = await embeddingService.embed(userMessage);
          const blob = EmbeddingService.serializeEmbedding(embedding);
          db.update(schema.interaction_outcomes)
            .set({ context_embedding: blob })
            .where(sql`${schema.interaction_outcomes.id} = ${insertedId}`)
            .run();
        } catch {
          // Embedding failure is silent — outcome is still stored without vector
        }
      });
    }
  }

  /**
   * Format the bias field as poetic prose for injection into the subconscious prompt.
   * Returns empty string if cold start — no injection happens.
   * NEVER reveals scores, mechanisms, or labels.
   */
  formatForPrompt(biasField: CompassBiasField): string {
    if (biasField.cold_start) return '';

    // Collect positively biased actions
    const positive = Object.values(biasField.biases)
      .filter((r) => r.bias_score > 0.15 && r.confidence > 0.2)
      .sort((a, b) => b.bias_score - a.bias_score)
      .slice(0, 2);

    if (positive.length === 0) return '';

    const fragments: string[] = [];

    for (const action of positive) {
      const phrase = this.actionToPoetry(action.action_type, action.bias_score);
      if (phrase) fragments.push(phrase);
    }

    if (fragments.length === 0) return '';

    return fragments.join(' ') + (biasField.diversity_factor < 0.4 ? ' Todo converge en un mismo lugar.' : '');
  }

  // ── Private ──────────────────────────────────────────────────────

  private async computeActionBias(
    candidateAction: string,
    queryEmbedding: Float32Array | null,
    topK: number,
  ): Promise<ActionBiasResult> {
    let rows: OutcomeRow[];

    if (queryEmbedding !== null) {
      // Load all outcomes for this action type (up to topK * 10 as candidates)
      rows = this.db
        .select()
        .from(schema.interaction_outcomes)
        .where(sql`${schema.interaction_outcomes.action_type} = ${candidateAction}`)
        .orderBy(desc(schema.interaction_outcomes.timestamp))
        .limit(topK * 10)
        .all() as unknown as OutcomeRow[];

      // Sort by cosine similarity to query
      const scored: Array<{ row: OutcomeRow; sim: number }> = [];
      for (const row of rows) {
        if (row.context_embedding) {
          const memVec = EmbeddingService.deserializeEmbedding(row.context_embedding);
          const sim = this.cosineSimilarity(queryEmbedding, memVec);
          scored.push({ row, sim });
        } else {
          // No embedding yet — give it a neutral similarity
          scored.push({ row, sim: 0.5 });
        }
      }
      scored.sort((a, b) => b.sim - a.sim);
      rows = scored.slice(0, topK).map((s) => s.row);
    } else {
      // Fallback: most recent outcomes
      rows = this.db
        .select()
        .from(schema.interaction_outcomes)
        .where(sql`${schema.interaction_outcomes.action_type} = ${candidateAction}`)
        .orderBy(desc(schema.interaction_outcomes.timestamp))
        .limit(topK)
        .all() as unknown as OutcomeRow[];
    }

    if (rows.length === 0) {
      return { action_type: candidateAction, bias_score: 0, sample_count: 0, confidence: 0 };
    }

    let weightedSum = 0;
    let weightTotal = 0;

    for (const row of rows) {
      const decay = this.decayWeight(row.timestamp);
      let sim = 1.0;

      if (queryEmbedding !== null && row.context_embedding) {
        const memVec = EmbeddingService.deserializeEmbedding(row.context_embedding);
        sim = this.cosineSimilarity(queryEmbedding, memVec);
      }

      const weight = decay * sim * row.outcome_magnitude;
      weightedSum += weight * row.outcome_valence;
      weightTotal += weight;
    }

    const biasScore = weightTotal > 0 ? weightedSum / weightTotal : 0;
    const confidence = Math.min(1, rows.length / BIAS_TOP_K);

    return {
      action_type: candidateAction,
      bias_score: Math.max(-1, Math.min(1, biasScore)),
      sample_count: rows.length,
      confidence,
    };
  }

  /** Exponential decay: 1.0 at recording time, 0.5 at BIAS_HALF_LIFE_MS */
  private decayWeight(timestampMs: number): number {
    return Math.exp(-Math.LN2 * (Date.now() - timestampMs) / BIAS_HALF_LIFE_MS);
  }

  /** Cosine similarity between two Float32Arrays */
  private cosineSimilarity(a: Float32Array, b: Float32Array): number {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i]! * b[i]!;
      na += a[i]! * a[i]!;
      nb += b[i]! * b[i]!;
    }
    return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-8);
  }

  /** Count total rows in interaction_outcomes */
  private getTotalCount(): number {
    const row = this.db.get(sql`SELECT COUNT(*) as cnt FROM interaction_outcomes`) as
      | { cnt: number }
      | undefined;
    return row?.cnt ?? 0;
  }

  /** Get distinct action_type values from the table */
  private getDistinctActionTypes(): string[] {
    const rows = this.db.all(
      sql`SELECT DISTINCT action_type FROM interaction_outcomes`,
    ) as Array<{ action_type: string }>;
    return rows.map((r) => r.action_type);
  }

  /**
   * Compute normalized Shannon entropy of the action distribution.
   * 1.0 = perfectly uniform; 0.0 = all weight on one action.
   */
  private computeDiversityFactor(biases: Record<string, ActionBiasResult>): number {
    const scores = Object.values(biases).map((r) => Math.abs(r.bias_score));
    const total = scores.reduce((s, v) => s + v, 0);
    if (total === 0 || scores.length <= 1) return 1;

    let entropy = 0;
    for (const s of scores) {
      const p = s / total;
      if (p > 0) entropy -= p * Math.log2(p);
    }
    return entropy / Math.log2(scores.length);
  }

  /**
   * Convert an action type label to evocative prose.
   * Never exposes scores or technical terms.
   */
  private actionToPoetry(actionType: string, biasScore: number): string {
    const intensity = Math.abs(biasScore);
    const qualifier = intensity > 0.6 ? 'fuerte' : 'suave';

    const mappings: Record<string, string> = {
      curiosity: `Una inclinación ${qualifier} hacia la exploración tiñe el momento.`,
      withdrawal: `Algo en el fondo pide recogerse, guardar silencio.`,
      approach: `Un impulso a acercarse, a tender puentes, persiste debajo de todo.`,
      reflection: `El peso de lo vivido empuja hacia adentro, hacia la contemplación.`,
      challenge: `Una tensión creativa busca salida — quiere encontrar resistencia.`,
      support: `Una corriente cálida, casi imperceptible, tira hacia el otro.`,
      analysis: `La mente busca estructura en lo que parece disperso.`,
      play: `Algo liviano flota cerca de la superficie, quiere jugar.`,
    };

    // Try exact match first
    if (actionType in mappings) return mappings[actionType]!;

    // Generic fallback based on score sign
    return biasScore > 0
      ? `Una inclinación ${qualifier} marca la dirección sin nombrarse.`
      : '';
  }
}

// ── Factory ──────────────────────────────────────────────────────

export function createCompassBiasService(db: DB): CompassBiasService {
  return new CompassBiasService(db);
}
