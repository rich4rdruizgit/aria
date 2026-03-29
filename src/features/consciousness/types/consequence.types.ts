/**
 * ARIA — Consequence types (Phase 2.3)
 *
 * A consequence captures the downstream effects of a decision:
 * pillar impacts, compass pulls, and sediment marks to deposit.
 */

import type { DecisionId, Timestamp } from '@/types/common';

export interface Consequence {
  id: string;
  decisionId: DecisionId;
  /** Pillar key -> delta value (positive = alignment, negative = violation) */
  pillar_impacts: Record<string, number>;
  /** Direction and strength of compass pull */
  compass_pull: { angle: number; magnitude: number };
  /** Mark descriptions to deposit into sediment */
  sediment_marks: string[];
  /** Filled later by judgment cycle */
  regret_actual?: number;
  timestamp: Timestamp;
}
