/**
 * ARIA — Compass & Pillar types (CMP-01 → CMP-11)
 *
 * The compass is ARIA's internal orientation — a felt sense of direction
 * derived from pillars, sediment, and judgment cycles.
 */

import type { Timestamp } from '@/types/common';

export interface CompassState {
  /** Human-readable direction label (e.g. "curiosity", "withdrawal") */
  direction: string;
  /** Strength of the current heading: 0.0 – 1.0 */
  magnitude: number;
  /** Symbolic representation of the current direction */
  symbol: string;
  /** Qualitative description of what the compass is drawn toward */
  pull: string;
  /** Compass heading in degrees: 0 – 360 */
  angle: number;
  /** Resistance to change: 0.0 (frictionless) – 1.0 (locked) */
  inertia: number;
  /** Internal consistency of the compass reading: 0.0 – 1.0 */
  coherence: number;
  /** Rate of angular change per judgment cycle (degrees) */
  drift_rate: number;
  last_calibration: Timestamp;
  history: CompassSnapshot[];
}

export interface CompassSnapshot {
  direction: string;
  magnitude: number;
  angle: number;
  timestamp: Timestamp;
}

export interface CompassDelta {
  angle_shift: number;
  magnitude_delta: number;
  wobble_delta: number;
  new_direction?: string;
  new_symbol?: string;
  new_pull?: string;
  source: 'judgment' | 'sediment' | 'session_restore';
}

// ── Pillars ───────────────────────────────────────────────────────

/** How the pillar came into existence */
export type PillarOrigin = 'seed' | 'emergent' | 'inherited';

export interface Pillar {
  id: string;
  name: string;
  /** Weight in compass calculations: 0.0 – 1.0 */
  functional_weight: number;
  active: boolean;
  origin: PillarOrigin;
  formed_at: Timestamp;
  /** IDs of signals/decisions/grooves that shaped this pillar */
  influenced_by: string[];
}

export interface PillarValue {
  /** Current value: 0.0 – 1.0 */
  current: number;
  /** Stable baseline before recent fluctuations */
  baseline: number;
  /** Rate of change (positive = rising, negative = falling) */
  momentum: number;
  /** How much the last judgment cycle shifted this value */
  last_judgment_impact: number;
}

export interface PillarState {
  self: PillarValue;
  temporal: PillarValue;
  consequences: PillarValue;
  agency: PillarValue;
  /** Emergent pillars — max 7 total including the 4 seed pillars */
  [key: string]: PillarValue;
}

export interface PillarDelta {
  pillar: string;
  delta: number;
  source: 'judgment' | 'sediment' | 'session_restore';
  reason: string;
}
