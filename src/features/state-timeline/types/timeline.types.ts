import type { DeathCause, DeathEvent, LifecycleMetrics, MutationRecord } from '@/features/lifecycle/types/lifecycle.types';
import type { GenerationId } from '@/types/common';

export interface CycleEntry {
  id: string;
  cycle_number: number;
  timestamp: number;
  compass?: {
    angle_shift: number;
    magnitude_delta: number;
    new_direction?: string;
    new_pull?: string;
  };
  pillar_deltas: Array<{
    pillar: string;
    delta: number;
    reason: string;
  }>;
  environment?: {
    weather: string;
    terrain: string;
    light: string;
  };
  signal_count: number;
}

// ── Lifecycle display types ─────────────────────────────────────

/** Generation summary for timeline display */
export interface GenerationSummary {
  id: GenerationId;
  number: number;
  born_at: number;
  died_at: number | null;
  cause_of_death: DeathCause | null;
  biological_age_at_death: number | null;
  /** Traits that persisted from the parent */
  trait_count: number;
}

/** Current generation status for the timeline header */
export interface TimelineGenerationStatus {
  generation_number: number;
  born_at: number;
  chronological_age_ms: number;
  biological_age: number;
  is_senescent: boolean;
  metrics: LifecycleMetrics;
  death_proximity: Record<DeathCause, number>;
}

/** Genealogy tree: list of all generations */
export interface GenealogyTree {
  generations: GenerationSummary[];
  current_id: GenerationId | null;
}

/** Trait evolution entry for tracking a trait across generations */
export interface TraitEvolution {
  generation_number: number;
  trait_id: string;
  trait_type: 'disposition' | 'compass_bias' | 'pillar_baseline';
  parent_value: number;
  child_value: number;
  survived: boolean;
  mutation_type: MutationRecord['mutation_type'];
}

/** Death notification payload for the UI */
export interface DeathNotification {
  event: DeathEvent;
  new_generation_number: number;
  /** Timestamp when the notification should auto-dismiss */
  dismiss_at: number;
}
