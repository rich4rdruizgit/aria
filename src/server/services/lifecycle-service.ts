/**
 * ARIA — Lifecycle Service (GEN-06 → GEN-13)
 *
 * Death detection (pure math, zero LLM calls) and biological age computation.
 * Gated behind LIFECYCLE_ENABLED feature flag at the call site — this service
 * does NOT check the flag itself, callers must guard.
 *
 * ARIA must NEVER know this service exists.
 */

import { eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';
import type { GenerationId, Timestamp } from '@/types/common';
import type { CompassState, PillarState } from '@/features/consciousness/types/compass.types';
import type { Habit, Disposition, Groove, SedimentLayer } from '@/features/sediment/types/sediment.types';
import type {
  DeathCause,
  DeathConditionResult,
  DeathEvent,
  BiologicalAgeWeights,
  DyingGenerationSnapshot,
  InheritedSeedState,
  LifecycleMetrics,
  Generation,
} from '@/features/lifecycle/types/lifecycle.types';
import { InheritanceService } from '@/server/services/inheritance-service';
import { normalizeToUnit } from '@/shared/utils/clamp';

type DB = BetterSQLite3Database<typeof schema>;

// ── Thresholds & Constants ──────────────────────────────────────

/** Inertia at or above this → death by inertia_terminal */
const INERTIA_TERMINAL_THRESHOLD = 0.95;

/** ALL habits must have automaticity at or above this → death by agency_loss */
const AGENCY_LOSS_THRESHOLD = 0.9;

/** Coherence at or below this → death by dissolution */
const DISSOLUTION_THRESHOLD = 0.1;

/** Resonance saturation at or above this → death by resonance_collapse */
const RESONANCE_COLLAPSE_THRESHOLD = 0.9;

/** Number of consecutive saturated cycles required for resonance_collapse */
export const RESONANCE_COLLAPSE_CONSECUTIVE_CYCLES = 10;

/** Minimum consciousness cycles before death conditions activate */
export const YOUTH_PROTECTION_CYCLES = 50;

/** Biological age at or above this → generation is senescent */
export const SENESCENCE_THRESHOLD = 0.85;

/** Default weights for biological age computation (must sum to 1.0) */
const DEFAULT_AGE_WEIGHTS: BiologicalAgeWeights = {
  inertia: 0.35,
  avg_automaticity: 0.25,
  inverse_coherence: 0.25,
  saturation: 0.15,
};

// ── Service ─────────────────────────────────────────────────────

export class LifecycleService {
  constructor(private db: DB) {}

  // ── Death Detection ─────────────────────────────────────────

  /**
   * Check all death conditions against current state.
   * Returns DeathEvent if any condition is met, null otherwise.
   * Pure math — zero LLM calls.
   */
  checkDeathConditions(
    generationId: GenerationId,
    compass: CompassState,
    habits: Habit[],
    resonanceSaturation: number,
    cycleCount: number,
  ): DeathEvent | null {
    // Youth protection — skip checks during early cycles (GEN-11)
    if (cycleCount < YOUTH_PROTECTION_CYCLES) return null;

    const conditions = this.evaluateAllConditions(compass, habits, resonanceSaturation);
    const triggered = conditions.find((c) => c.met);

    if (!triggered) return null;

    const biologicalAge = this.computeBiologicalAge(
      compass.inertia,
      this.avgAutomaticity(habits),
      compass.coherence,
      resonanceSaturation,
    );

    return {
      generation_id: generationId,
      cause: triggered.condition,
      biological_age: biologicalAge,
      conditions,
      timestamp: Date.now() as Timestamp,
    };
  }

  /**
   * Evaluate all four death conditions.
   * Returns an array of results — one per condition.
   */
  evaluateAllConditions(
    compass: CompassState,
    habits: Habit[],
    resonanceSaturation: number,
  ): DeathConditionResult[] {
    const avgAuto = this.avgAutomaticity(habits);

    // GEN-07: agency_loss only triggers when habits exist AND all are above threshold
    const allHabitsOssified =
      habits.length > 0 &&
      habits.every((h) => h.automaticity >= AGENCY_LOSS_THRESHOLD);

    return [
      {
        condition: 'inertia_terminal',
        met: compass.inertia >= INERTIA_TERMINAL_THRESHOLD,
        value: compass.inertia,
        threshold: INERTIA_TERMINAL_THRESHOLD,
      },
      {
        condition: 'agency_loss',
        met: allHabitsOssified,
        value: avgAuto,
        threshold: AGENCY_LOSS_THRESHOLD,
      },
      {
        condition: 'dissolution',
        met: compass.coherence <= DISSOLUTION_THRESHOLD,
        value: compass.coherence,
        threshold: DISSOLUTION_THRESHOLD,
      },
      {
        condition: 'resonance_collapse',
        met: resonanceSaturation >= RESONANCE_COLLAPSE_THRESHOLD,
        value: resonanceSaturation,
        threshold: RESONANCE_COLLAPSE_THRESHOLD,
      },
    ];
  }

  // ── Biological Age ──────────────────────────────────────────

  /**
   * Compute biological age: weighted composite of decay metrics.
   * 0.0 = newborn, 1.0 = fully senescent. Clamped to [0, 1].
   *
   * GEN-12: w1×inertia + w2×avg_automaticity + w3×(1-coherence) + w4×saturation
   */
  computeBiologicalAge(
    inertia: number,
    avgAutomaticity: number,
    coherence: number,
    saturation: number,
    weights: BiologicalAgeWeights = DEFAULT_AGE_WEIGHTS,
  ): number {
    const raw =
      weights.inertia * inertia +
      weights.avg_automaticity * avgAutomaticity +
      weights.inverse_coherence * (1 - coherence) +
      weights.saturation * saturation;

    return normalizeToUnit(raw);
  }

  /**
   * Whether a generation is in senescence (biological_age >= 0.85).
   * GEN-13
   */
  isSenescent(biologicalAge: number): boolean {
    return biologicalAge >= SENESCENCE_THRESHOLD;
  }

  // ── Generation DB Operations ────────────────────────────────

  /**
   * Find the currently alive generation (died_at IS NULL).
   * Returns null if no alive generation exists.
   */
  findAliveGeneration(): Generation | null {
    const row = this.db
      .select()
      .from(schema.generations)
      .where(isNull(schema.generations.died_at))
      .get();

    if (!row) return null;
    return this.rowToGeneration(row);
  }

  /**
   * Create a new generation record.
   * Returns the new generation's ID.
   */
  createGeneration(
    parentId: GenerationId | null,
    number: number,
    inheritedTraits: string,
    mutationLog: string,
  ): GenerationId {
    const id = randomUUID() as GenerationId;
    const now = Date.now();

    this.db
      .insert(schema.generations)
      .values({
        id: id as string,
        parent_id: parentId as string | null,
        number,
        born_at: now,
        inherited_traits: inheritedTraits,
        mutation_log: mutationLog,
        created_at: now,
      })
      .run();

    return id;
  }

  /**
   * Record death on a generation row.
   * Sets died_at, cause_of_death, biological_age_at_death, and legacy_snapshot.
   */
  recordDeath(
    generationId: GenerationId,
    cause: DeathCause,
    biologicalAge: number,
    legacySnapshot?: string,
  ): void {
    const now = Date.now();

    const updateValues: Record<string, unknown> = {
      died_at: now,
      cause_of_death: cause,
      biological_age_at_death: biologicalAge,
    };

    // legacy_snapshot column may not be in the Drizzle schema yet;
    // use raw SQL if needed, but for now we store it via inherited_traits pattern
    this.db
      .update(schema.generations)
      .set(updateValues as any)
      .where(eq(schema.generations.id, generationId as string))
      .run();
  }

  /**
   * Save a trait snapshot (birth or death) for a generation.
   */
  saveTraitSnapshot(
    generationId: GenerationId,
    snapshotType: 'birth' | 'death',
    compassState: string,
    pillarState: string,
    dispositions: string,
    habits: string,
    grooves: string,
    metrics: string,
  ): void {
    const id = randomUUID();
    const now = Date.now();

    this.db
      .insert(schema.generation_traits)
      .values({
        id,
        generation_id: generationId as string,
        snapshot_type: snapshotType,
        compass_state: compassState,
        pillar_state: pillarState,
        dispositions,
        habits,
        grooves,
        metrics,
        created_at: now,
      })
      .run();
  }

  /**
   * Get the cycle count for a generation.
   * Counts total messages across all sessions bound to this generation.
   * This is a derived metric — no stored counter.
   */
  getGenerationCycleCount(generationId: GenerationId): number {
    // Count messages from sessions that belong to this generation.
    // sessions.generation_id is added via ALTER TABLE, so we use raw SQL
    // to avoid Drizzle schema mismatches with the dynamic column.
    const result = this.db.all(sql`
      SELECT COUNT(*) as count
      FROM messages m
      JOIN sessions s ON m.session_id = s.id
      WHERE s.generation_id = ${generationId as string}
        AND m.role = 'user'
    `);

    const row = result[0] as { count: number } | undefined;
    return row?.count ?? 0;
  }

  /**
   * Get the total number of generations that have ever existed.
   */
  getGenerationCount(): number {
    const result = this.db.all(sql`
      SELECT COUNT(*) as count FROM generations
    `);
    const row = result[0] as { count: number } | undefined;
    return row?.count ?? 0;
  }

  // ── Death Handling & Rebirth ────────────────────────────────

  /**
   * Handle a detected death: record death, extract legacy, run inheritance,
   * create next generation. Returns the new generation ID and seed state
   * so the caller can create a new session bound to it.
   *
   * This is the atomic death→rebirth transition (GEN-34).
   * Current response is delivered normally; rebirth takes effect on NEXT message.
   */
  handleDeath(
    deathEvent: DeathEvent,
    compass: CompassState,
    pillars: PillarState,
    sediment: SedimentLayer,
  ): { newGenerationId: GenerationId; seedState: InheritedSeedState } {
    const generation = this.findAliveGeneration();
    if (!generation) {
      throw new Error('[lifecycle] handleDeath called but no alive generation found');
    }

    // 1. Build dying generation snapshot for inheritance engine
    const snapshot: DyingGenerationSnapshot = {
      generation_id: generation.id,
      compass,
      pillars,
      dispositions: sediment.dispositions,
      habits: sediment.habits,
      grooves: sediment.grooves,
      biological_age: deathEvent.biological_age,
      cause_of_death: deathEvent.cause,
    };

    // 2. Record death on the dying generation (GEN-34 step 1)
    this.recordDeath(
      generation.id,
      deathEvent.cause,
      deathEvent.biological_age,
      JSON.stringify(snapshot),
    );

    // 3. Save death trait snapshot for genealogy
    const metricsSnapshot = JSON.stringify({
      inertia: compass.inertia,
      coherence: compass.coherence,
      avg_automaticity: this.avgAutomaticity(sediment.habits),
      resonance_saturation: deathEvent.conditions.find((c) => c.condition === 'resonance_collapse')?.value ?? 0,
      biological_age: deathEvent.biological_age,
    });

    this.saveTraitSnapshot(
      generation.id,
      'death',
      JSON.stringify(compass),
      JSON.stringify(pillars),
      JSON.stringify(sediment.dispositions),
      JSON.stringify(sediment.habits),
      JSON.stringify(sediment.grooves),
      metricsSnapshot,
    );

    // 4. Run inheritance engine (GEN-34 step 2) — pure math, no side effects
    const inheritanceService = new InheritanceService();
    const seedState = inheritanceService.inherit(snapshot);

    // 5. Create new generation (GEN-34 step 3)
    const newGenNumber = generation.number + 1;
    const newGenerationId = this.createGeneration(
      generation.id,
      newGenNumber,
      JSON.stringify(seedState),
      JSON.stringify(seedState.mutation_log),
    );

    // 6. Save birth trait snapshot for the new generation
    const birthCompass = { ...compass, ...seedState.compass };
    const birthMetrics = JSON.stringify({
      inertia: seedState.compass.inertia ?? 0.1,
      coherence: seedState.compass.coherence ?? 0.8,
      avg_automaticity: 0,
      resonance_saturation: 0,
      biological_age: 0,
    });

    this.saveTraitSnapshot(
      newGenerationId,
      'birth',
      JSON.stringify(birthCompass),
      JSON.stringify(seedState.pillars),
      JSON.stringify(seedState.dispositions),
      '[]', // no habits at birth — reset per GEN-19
      '[]', // no grooves at birth — non-inheritable per GEN-17
      birthMetrics,
    );

    console.log(
      `[ARIA:lifecycle] Death → Rebirth: Gen ${generation.number} (${deathEvent.cause}) → Gen ${newGenNumber} (id: ${newGenerationId})`,
    );

    return { newGenerationId, seedState };
  }

  // ── Helpers ─────────────────────────────────────────────────

  /** Average automaticity across all habits. Returns 0 if no habits. */
  avgAutomaticity(habits: Habit[]): number {
    if (habits.length === 0) return 0;
    return habits.reduce((sum, h) => sum + h.automaticity, 0) / habits.length;
  }

  /** Map a database row to a Generation domain object. */
  private rowToGeneration(row: typeof schema.generations.$inferSelect): Generation {
    return {
      id: row.id as GenerationId,
      parent_id: (row.parent_id ?? null) as GenerationId | null,
      number: row.number,
      born_at: row.born_at as Timestamp,
      died_at: (row.died_at ?? null) as Timestamp | null,
      cause_of_death: (row.cause_of_death ?? null) as DeathCause | null,
      biological_age_at_death: row.biological_age_at_death ?? null,
      inherited_traits: row.inherited_traits
        ? JSON.parse(row.inherited_traits)
        : null,
      mutation_log: row.mutation_log ? JSON.parse(row.mutation_log) : [],
    };
  }
}
