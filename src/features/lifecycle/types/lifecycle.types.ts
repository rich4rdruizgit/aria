/**
 * ARIA — Generational lifecycle types (GEN-01 → GEN-35)
 *
 * Types for the generational lifecycle system: death detection,
 * biological age, inheritance, and genealogy.
 * ARIA must NEVER know these types exist — they are for the system only.
 */

import type { GenerationId, Timestamp } from '@/types/common';
import type { CompassState, PillarState } from '@/features/consciousness/types/compass.types';
import type { Disposition, Habit, Groove } from '@/features/sediment/types/sediment.types';

// ── Death ────────────────────────────────────────────────────────

/** Cause of generational death — each maps to a pure-math condition */
export type DeathCause =
  | 'inertia_terminal'    // inertia >= 0.95
  | 'agency_loss'         // ALL habits automaticity >= 0.9
  | 'dissolution'         // coherence <= 0.1
  | 'resonance_collapse'  // resonance saturation >= 0.9 for N consecutive cycles
  | 'entropy_collapse';   // vitality below DEATH_THRESHOLD for DEATH_WINDOW consecutive cycles

/** Result of evaluating a single death condition */
export interface DeathConditionResult {
  condition: DeathCause;
  met: boolean;
  /** Current metric value that was checked */
  value: number;
  /** Threshold that triggers death for this condition */
  threshold: number;
}

/** Emitted when death is detected — triggers inheritance and rebirth */
export interface DeathEvent {
  generation_id: GenerationId;
  cause: DeathCause;
  biological_age: number;
  conditions: DeathConditionResult[];
  timestamp: Timestamp;
}

// ── Biological Age ───────────────────────────────────────────────

/** Weights for the biological age weighted-average computation */
export interface BiologicalAgeWeights {
  inertia: number;            // default 0.35
  avg_automaticity: number;   // default 0.25
  inverse_coherence: number;  // default 0.25
  saturation: number;         // default 0.15
}

// ── Inheritance ──────────────────────────────────────────────────

/** Snapshot of a dying generation's inheritable state */
export interface DyingGenerationSnapshot {
  generation_id: GenerationId;
  compass: CompassState;
  pillars: PillarState;
  dispositions: Disposition[];
  habits: Habit[];
  grooves: Groove[];
  biological_age: number;
  cause_of_death: DeathCause;
}

/** Seed state for a new generation produced by the inheritance engine */
export interface InheritedSeedState {
  compass: Partial<CompassState>;
  pillars: PillarState;
  dispositions: Disposition[];
  mutation_log: MutationRecord[];
}

/** Record of a single trait mutation during inheritance */
export interface MutationRecord {
  trait_type: 'disposition' | 'compass_bias' | 'pillar_baseline';
  trait_id: string;
  parent_value: number;
  child_value: number;
  survived: boolean;
  mutation_type: 'weakened' | 'drift' | 'noise' | 'died';
}

// ── Lifecycle Metrics ────────────────────────────────────────────

/** Metrics used for death detection and biological age computation */
export interface LifecycleMetrics {
  inertia: number;
  coherence: number;
  avg_habit_automaticity: number;
  resonance_saturation: number;
  biological_age: number;
  cycle_count: number;
}

// ── Generation Record ────────────────────────────────────────────

/** Generation record as stored and queried from the DB */
export interface Generation {
  id: GenerationId;
  parent_id: GenerationId | null;
  number: number;
  born_at: Timestamp;
  died_at: Timestamp | null;
  cause_of_death: DeathCause | null;
  biological_age_at_death: number | null;
  inherited_traits: InheritedSeedState | null;
  mutation_log: MutationRecord[];
}

/** Current generation status — for the genealogy API / UI display */
export interface GenerationStatus {
  generation: Generation;
  current_metrics: LifecycleMetrics;
  /** How close each death condition is to triggering: 0.0 (healthy) → 1.0 (at threshold) */
  death_proximity: Record<DeathCause, number>;
  session_count: number;
}
