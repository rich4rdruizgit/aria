/**
 * ARIA — Vector Inheritance Service (T4)
 *
 * Generational inheritance via vectorial disposition space.
 * When a generation dies:
 *   1. Copies sediment_dispositions to next generation with gaussian mutation.
 *   2. Deletes episodic memory (memory_embeddings, interaction_outcomes, vitality_history).
 *
 * This produces "fears without origin": inherited dispositions with negative valence
 * but no episodic memories to justify them.
 *
 * Must be called AFTER lifecycle handleDeath() creates the new generation record.
 * Gated behind isVectorInheritanceEnabled() at the call site.
 */

import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';

type DB = BetterSQLite3Database<typeof schema>;

// ── Constants ─────────────────────────────────────────────────────

/** Base sigma for gaussian noise on strength mutation */
export const BASE_SIGMA = 0.02;

/** Time scale for sigma growth: sigma grows as log(1 + age/MUTATION_SCALE_MS) */
export const MUTATION_SCALE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

/** Min/max multiplier for avg_valence mutation */
export const VALENCE_INHERIT_MIN = 0.8;
export const VALENCE_INHERIT_MAX = 1.2;

// ── Result types ──────────────────────────────────────────────────

/** Summary of a single disposition mutation during inheritance */
export interface MutationSummary {
  parent_id: string;
  original_label: string;
  sigma_applied: number;
  strength_before: number;
  strength_after: number;
  valence_before: number;
  valence_after: number;
}

/** Result of a single inheritance run */
export interface VectorInheritanceResult {
  dispositions_inherited: number;
  memories_deleted: number;
  outcomes_deleted: number;
  vitality_deleted: number;
  mutations: MutationSummary[];
}

// ── Service ───────────────────────────────────────────────────────

export class VectorInheritanceService {
  constructor(private readonly db: DB) {}

  /**
   * Main entry point — call after lifecycle creates the new generation.
   *
   * @param dyingGenerationId  UUID of the generation that just died
   * @param newGenerationId    UUID of the newly created generation
   * @param deathTimestamp     Unix timestamp in ms when death occurred
   */
  inherit(
    dyingGenerationId: string,
    newGenerationId: string,
    deathTimestamp: number,
  ): VectorInheritanceResult {
    // 1. Resolve dying generation number for interaction_outcomes DELETE
    const genRow = this.db
      .select({ number: schema.generations.number })
      .from(schema.generations)
      .where(eq(schema.generations.id, dyingGenerationId))
      .get();

    const dyingGenNumber = genRow?.number ?? 0;

    // 2. Load dispositions from the dying generation
    const dispositions = this.db
      .select()
      .from(schema.sediment_dispositions)
      .where(eq(schema.sediment_dispositions.generation_id, dyingGenerationId))
      .all();

    // 3. Mutate and insert into new generation
    const mutations: MutationSummary[] = [];
    const now = Date.now();

    for (const d of dispositions) {
      const sigma = this.computeSigma(d.created_at, deathTimestamp);
      const strengthAfter = this.addGaussianNoise(d.strength, sigma);
      const valenceBefore = d.avg_valence;
      const valenceAfter =
        valenceBefore *
        (VALENCE_INHERIT_MIN + Math.random() * (VALENCE_INHERIT_MAX - VALENCE_INHERIT_MIN));

      this.db
        .insert(schema.sediment_dispositions)
        .values({
          id: randomUUID(),
          groove_id: null, // inherited dispositions are not tied to a groove
          tendency: d.tendency,
          strength: strengthAfter,
          context_sensitivity: d.context_sensitivity,
          generation_id: newGenerationId,
          created_at: now,
          updated_at: now,
          inherited: 1,
          avg_valence: valenceAfter,
          parent_disposition_id: d.id,
        })
        .run();

      mutations.push({
        parent_id: d.id,
        original_label: d.tendency,
        sigma_applied: sigma,
        strength_before: d.strength,
        strength_after: strengthAfter,
        valence_before: valenceBefore,
        valence_after: valenceAfter,
      });
    }

    // 4. Delete episodic memory of the dying generation
    const { memoriesDeleted, outcomesDeleted, vitalityDeleted } =
      this.deleteEpisodicMemory(dyingGenerationId, dyingGenNumber);

    console.log(
      `[ARIA:vector-inheritance] Gen ${dyingGenNumber} → new gen: ` +
        `${mutations.length} dispositions inherited, ` +
        `${memoriesDeleted} memories deleted, ` +
        `${outcomesDeleted} outcomes deleted, ` +
        `${vitalityDeleted} vitality records deleted`,
    );

    return {
      dispositions_inherited: mutations.length,
      memories_deleted: memoriesDeleted,
      outcomes_deleted: outcomesDeleted,
      vitality_deleted: vitalityDeleted,
      mutations,
    };
  }

  // ── Private helpers ───────────────────────────────────────────

  /**
   * Delete all episodic memory belonging to the dying generation.
   * This is what produces "fears without origin" in the successor:
   * inherited dispositions with no supporting memories.
   */
  private deleteEpisodicMemory(
    dyingGenerationId: string,
    dyingGenerationNumber: number,
  ): { memoriesDeleted: number; outcomesDeleted: number; vitalityDeleted: number } {
    // Count before delete for reporting
    const memCount = this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.memory_embeddings)
      .where(eq(schema.memory_embeddings.generation_id, dyingGenerationId))
      .get();

    const outcomeCount = this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.interaction_outcomes)
      .where(eq(schema.interaction_outcomes.generation, dyingGenerationNumber))
      .get();

    const vitalityCount = this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.vitality_history)
      .where(eq(schema.vitality_history.generation_id, dyingGenerationId))
      .get();

    // Execute deletes
    this.db
      .delete(schema.memory_embeddings)
      .where(eq(schema.memory_embeddings.generation_id, dyingGenerationId))
      .run();

    this.db
      .delete(schema.interaction_outcomes)
      .where(eq(schema.interaction_outcomes.generation, dyingGenerationNumber))
      .run();

    this.db
      .delete(schema.vitality_history)
      .where(eq(schema.vitality_history.generation_id, dyingGenerationId))
      .run();

    return {
      memoriesDeleted: memCount?.count ?? 0,
      outcomesDeleted: outcomeCount?.count ?? 0,
      vitalityDeleted: vitalityCount?.count ?? 0,
    };
  }

  /**
   * Sigma grows logarithmically with disposition age.
   * Young dispositions (< 1 day): sigma ≈ BASE_SIGMA * 0.1
   * Week-old dispositions: sigma ≈ BASE_SIGMA * 0.69
   * Month-old: sigma ≈ BASE_SIGMA * 1.46
   */
  private computeSigma(dispositionCreatedAt: number, deathTimestamp: number): number {
    const ageMs = Math.max(0, deathTimestamp - dispositionCreatedAt);
    return BASE_SIGMA * Math.log(1 + ageMs / MUTATION_SCALE_MS);
  }

  /**
   * Add gaussian noise to a float using Box-Muller transform.
   * Result is clamped to [0, 1].
   */
  private addGaussianNoise(value: number, sigma: number): number {
    const noise = sigma * this.gaussianRandom();
    return Math.max(0, Math.min(1, value + noise));
  }

  /**
   * Box-Muller transform: generates a standard normal random variable.
   * Avoids log(0) by rejecting u1 = 0.
   */
  private gaussianRandom(): number {
    let u1: number;
    do {
      u1 = Math.random();
    } while (u1 === 0);
    const u2 = Math.random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
}

// ── Factory ───────────────────────────────────────────────────────

export function createVectorInheritanceService(db: DB): VectorInheritanceService {
  return new VectorInheritanceService(db);
}
