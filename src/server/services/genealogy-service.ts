/**
 * ARIA — Genealogy Service (GEN-23 → GEN-26)
 *
 * Query interface for the generational lineage tree.
 * This service is for the USER, NOT for ARIA.
 * It MUST NOT be injected into the consciousness pipeline (GEN-26).
 *
 * Provides:
 * - Full lineage tree (all generations, ordered)
 * - Single generation detail with trait snapshots
 * - Trait history across generations (how a trait evolved over time)
 */

import { eq, asc, sql, isNull } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';
import type { GenerationId, Timestamp } from '@/types/common';
import type {
  Generation,
  DeathCause,
  LifecycleMetrics,
  GenerationStatus,
} from '@/features/lifecycle/types/lifecycle.types';
import { LifecycleService } from '@/server/services/lifecycle-service';

type DB = BetterSQLite3Database<typeof schema>;

// ── Types for API responses ─────────────────────────────────────

/** Summary of a generation for the tree view */
export interface GenerationSummary {
  id: string;
  number: number;
  parent_id: string | null;
  born_at: number;
  died_at: number | null;
  cause_of_death: DeathCause | null;
  biological_age_at_death: number | null;
  lifespan_ms: number | null;
  session_count: number;
  disposition_count: number;
}

/** Full detail for a single generation */
export interface GenerationDetail {
  generation: Generation;
  traits: {
    birth: TraitSnapshot | null;
    death: TraitSnapshot | null;
  };
  session_count: number;
  message_count: number;
}

/** Parsed trait snapshot from generation_traits */
export interface TraitSnapshot {
  snapshot_type: 'birth' | 'death';
  compass_state: Record<string, unknown>;
  pillar_state: Record<string, unknown>;
  dispositions: Record<string, unknown>[];
  habits: Record<string, unknown>[];
  grooves: Record<string, unknown>[];
  metrics: Record<string, unknown>;
  created_at: number;
}

/** A single data point in a trait's history across generations */
export interface TraitHistoryEntry {
  generation_number: number;
  generation_id: string;
  /** Value at birth (inherited value) — null if trait didn't exist */
  birth_value: number | null;
  /** Value at death (final value) — null if generation still alive or trait didn't exist */
  death_value: number | null;
  /** Whether the trait was present in this generation */
  present: boolean;
  /** How the trait arrived: 'spontaneous' (first appearance), 'inherited', 'reappeared' */
  origin: 'spontaneous' | 'inherited' | 'reappeared' | 'absent';
}

/** Full trait lineage across all generations */
export interface TraitLineage {
  trait_name: string;
  trait_type: 'pillar' | 'disposition_tendency';
  first_appeared: number; // generation number
  generations_present: number;
  total_generations: number;
  currently_active: boolean;
  history: TraitHistoryEntry[];
}

// ── Service ─────────────────────────────────────────────────────

export class GenealogyService {
  constructor(private db: DB) {}

  // ── GEN-23: Full Lineage Tree ──────────────────────────────────

  /**
   * Get the full generation lineage as an ordered list from Gen 0 to current.
   * Returns summary data for each generation (no heavy JSON parsing).
   */
  getTree(): GenerationSummary[] {
    const rows = this.db
      .select()
      .from(schema.generations)
      .orderBy(asc(schema.generations.number))
      .all();

    return rows.map((row) => {
      // Count sessions for this generation
      const sessionCount = this.getSessionCountForGeneration(row.id);

      // Count dispositions from birth snapshot
      const dispositionCount = this.getDispositionCountFromBirthSnapshot(row.id);

      return {
        id: row.id,
        number: row.number,
        parent_id: row.parent_id,
        born_at: row.born_at,
        died_at: row.died_at ?? null,
        cause_of_death: (row.cause_of_death as DeathCause) ?? null,
        biological_age_at_death: row.biological_age_at_death ?? null,
        lifespan_ms: row.died_at ? row.died_at - row.born_at : null,
        session_count: sessionCount,
        disposition_count: dispositionCount,
      };
    });
  }

  // ── GEN-24: Single Generation Detail ───────────────────────────

  /**
   * Get full detail for a single generation, including decoded trait snapshots.
   */
  getGeneration(generationId: string): GenerationDetail | null {
    const row = this.db
      .select()
      .from(schema.generations)
      .where(eq(schema.generations.id, generationId))
      .get();

    if (!row) return null;

    // Load trait snapshots
    const traitRows = this.db
      .select()
      .from(schema.generation_traits)
      .where(eq(schema.generation_traits.generation_id, generationId))
      .all();

    const birthSnapshot = traitRows.find((t) => t.snapshot_type === 'birth');
    const deathSnapshot = traitRows.find((t) => t.snapshot_type === 'death');

    // Session and message counts
    const sessionCount = this.getSessionCountForGeneration(generationId);
    const messageCount = this.getMessageCountForGeneration(generationId);

    return {
      generation: this.rowToGeneration(row),
      traits: {
        birth: birthSnapshot ? this.parseTraitSnapshot(birthSnapshot) : null,
        death: deathSnapshot ? this.parseTraitSnapshot(deathSnapshot) : null,
      },
      session_count: sessionCount,
      message_count: messageCount,
    };
  }

  // ── GEN-25: Trait Tracking Across Generations ──────────────────

  /**
   * Track how a specific trait evolved across all generations.
   *
   * For pillars: tracks the pillar's current value at birth and death.
   * For disposition tendencies: tracks whether dispositions with that tendency
   * existed, and their strength at birth/death.
   */
  getTraitLineage(traitName: string): TraitLineage | null {
    const rows = this.db
      .select()
      .from(schema.generations)
      .orderBy(asc(schema.generations.number))
      .all();

    if (rows.length === 0) return null;

    // Determine trait type by checking if it's a known pillar name
    const PILLAR_NAMES = ['self', 'temporal', 'consequences', 'agency'];
    const traitType = PILLAR_NAMES.includes(traitName) ? 'pillar' : 'disposition_tendency';

    const history: TraitHistoryEntry[] = [];
    let firstAppeared: number | null = null;
    let generationsPresent = 0;
    let previouslyPresent = false;
    let currentlyActive = false;

    for (const genRow of rows) {
      // Load trait snapshots for this generation
      const traitRows = this.db
        .select()
        .from(schema.generation_traits)
        .where(eq(schema.generation_traits.generation_id, genRow.id))
        .all();

      const birthSnapshot = traitRows.find((t) => t.snapshot_type === 'birth');
      const deathSnapshot = traitRows.find((t) => t.snapshot_type === 'death');

      let birthValue: number | null = null;
      let deathValue: number | null = null;
      let present = false;

      if (traitType === 'pillar') {
        // Extract pillar value from snapshots
        birthValue = this.extractPillarValue(birthSnapshot, traitName);
        deathValue = this.extractPillarValue(deathSnapshot, traitName);
        // Seed pillars are always present
        present = birthValue !== null || deathValue !== null;
      } else {
        // Extract disposition tendency strength
        birthValue = this.extractDispositionStrength(birthSnapshot, traitName);
        deathValue = this.extractDispositionStrength(deathSnapshot, traitName);
        present = birthValue !== null || deathValue !== null;
      }

      // Determine origin
      let origin: TraitHistoryEntry['origin'] = 'absent';
      if (present) {
        if (firstAppeared === null) {
          origin = 'spontaneous';
          firstAppeared = genRow.number;
        } else if (!previouslyPresent) {
          origin = 'reappeared';
        } else {
          origin = 'inherited';
        }
        generationsPresent++;
      }

      // Track if alive generation has this trait
      if (present && genRow.died_at === null) {
        currentlyActive = true;
      }

      previouslyPresent = present;

      history.push({
        generation_number: genRow.number,
        generation_id: genRow.id,
        birth_value: birthValue,
        death_value: deathValue,
        present,
        origin,
      });
    }

    if (firstAppeared === null) return null;

    return {
      trait_name: traitName,
      trait_type: traitType,
      first_appeared: firstAppeared,
      generations_present: generationsPresent,
      total_generations: rows.length,
      currently_active: currentlyActive,
      history,
    };
  }

  // ── Helpers ────────────────────────────────────────────────────

  /** Count sessions bound to a generation via raw SQL (generation_id from ALTER TABLE) */
  private getSessionCountForGeneration(generationId: string): number {
    const result = this.db.all(sql`
      SELECT COUNT(*) as count
      FROM sessions
      WHERE generation_id = ${generationId}
    `);
    const row = result[0] as { count: number } | undefined;
    return row?.count ?? 0;
  }

  /** Count messages from sessions in a generation */
  private getMessageCountForGeneration(generationId: string): number {
    const result = this.db.all(sql`
      SELECT COUNT(*) as count
      FROM messages m
      JOIN sessions s ON m.session_id = s.id
      WHERE s.generation_id = ${generationId}
    `);
    const row = result[0] as { count: number } | undefined;
    return row?.count ?? 0;
  }

  /** Count dispositions from a generation's birth trait snapshot */
  private getDispositionCountFromBirthSnapshot(generationId: string): number {
    const snapshot = this.db
      .select({ dispositions: schema.generation_traits.dispositions })
      .from(schema.generation_traits)
      .where(eq(schema.generation_traits.generation_id, generationId))
      .get();

    if (!snapshot) return 0;
    try {
      const dispositions = JSON.parse(snapshot.dispositions);
      return Array.isArray(dispositions) ? dispositions.length : 0;
    } catch {
      return 0;
    }
  }

  /** Parse a trait snapshot row into a typed object */
  private parseTraitSnapshot(
    row: typeof schema.generation_traits.$inferSelect,
  ): TraitSnapshot {
    return {
      snapshot_type: row.snapshot_type as 'birth' | 'death',
      compass_state: JSON.parse(row.compass_state),
      pillar_state: JSON.parse(row.pillar_state),
      dispositions: JSON.parse(row.dispositions),
      habits: JSON.parse(row.habits),
      grooves: JSON.parse(row.grooves),
      metrics: JSON.parse(row.metrics),
      created_at: row.created_at,
    };
  }

  /** Extract a pillar's current value from a trait snapshot */
  private extractPillarValue(
    snapshotRow: typeof schema.generation_traits.$inferSelect | undefined,
    pillarName: string,
  ): number | null {
    if (!snapshotRow) return null;
    try {
      const pillarState = JSON.parse(snapshotRow.pillar_state);
      const pillar = pillarState[pillarName];
      if (pillar && typeof pillar === 'object' && 'current' in pillar) {
        return pillar.current;
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Extract a disposition's strength by tendency from a trait snapshot */
  private extractDispositionStrength(
    snapshotRow: typeof schema.generation_traits.$inferSelect | undefined,
    tendencyName: string,
  ): number | null {
    if (!snapshotRow) return null;
    try {
      const dispositions = JSON.parse(snapshotRow.dispositions);
      if (!Array.isArray(dispositions)) return null;

      // Find the strongest disposition with this tendency
      const matching = dispositions.filter(
        (d: any) => d.tendency === tendencyName,
      );
      if (matching.length === 0) return null;

      // Return max strength among matching dispositions
      return Math.max(...matching.map((d: any) => d.strength ?? 0));
    } catch {
      return null;
    }
  }

  /** Map a database row to a Generation domain object */
  private rowToGeneration(
    row: typeof schema.generations.$inferSelect,
  ): Generation {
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
