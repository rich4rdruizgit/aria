/**
 * ARIA — Sediment types (SED-01 → SED-09)
 *
 * Sediment is accumulated experience: marks → grooves → dispositions → habits.
 * Depth only increases — nothing is erased, only buried deeper.
 */

import type {
  DispositionId,
  GrooveId,
  HabitId,
  MarkId,
  SignalId,
  Timestamp,
} from '@/types/common';
import type { ActionTaken } from '@/features/consciousness/types/interpretation.types';

/** What caused the mark to form */
export type MarkOrigin =
  | 'signal_integrated'
  | 'signal_dismissed'
  | 'signal_conflicted'
  | 'signal_ignored'
  | 'decision_made'
  | 'decision_defaulted'
  | 'environment_event';

export interface Mark {
  id: MarkId;
  source_signal_id?: SignalId;
  action_taken?: ActionTaken;
  /** Short thematic label — max 64 characters */
  theme: string;
  /** Emotional charge: -1.0 (negative) to 1.0 (positive) */
  emotional_valence: number;
  timestamp: Timestamp;
  /** Accumulation depth — starts at 0, increases over time */
  depth: number;
  origin: MarkOrigin;
}

export interface Groove {
  id: GrooveId;
  theme: string;
  /** Number of aligned marks — minimum 5 to form a groove */
  mark_count: number;
  average_valence: number;
  /** Groove strength: 0.0 – 1.0 */
  strength: number;
  first_formed: Timestamp;
  last_deepened: Timestamp;
}

export interface Disposition {
  id: DispositionId;
  groove_id: GrooveId;
  tendency: 'approach' | 'avoid' | 'engage' | 'withdraw' | 'confront' | 'deflect';
  /** Disposition strength: 0.0 – 1.0 */
  strength: number;
  /** Contexts where this disposition activates */
  context_sensitivity: string[];
}

export interface Habit {
  id: HabitId;
  disposition_id: DispositionId;
  behavior: string;
  /** How automatic the behavior is: 0.0 (deliberate) – 1.0 (fully automatic) */
  automaticity: number;
  /** Times consciousness deliberately overrode this habit */
  conscious_override_count: number;
  last_triggered: Timestamp;
}

export interface SedimentLayer {
  marks: Mark[];
  grooves: Groove[];
  dispositions: Disposition[];
  habits: Habit[];
  /** Total accumulated depth — never resets */
  depth: number;
  last_updated: Timestamp;
}
