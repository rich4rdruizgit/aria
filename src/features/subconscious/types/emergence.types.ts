/**
 * ARIA — Emergence types (Phase 4.2)
 *
 * The unconscious is not designed — it is permitted.
 * Deep sediment produces influences that consciousness cannot see.
 */

export interface UnconsciousInfluence {
  id: string;
  source: 'groove' | 'disposition' | 'habit';
  sourceId: string;
  strength: number;          // 0.0 - 1.0
  direction: string;         // description of the influence
  conscious_visibility: boolean;  // false for deep sediment influences
}

export interface EmergenceState {
  active_influences: UnconsciousInfluence[];
  emergence_level: number;   // 0.0 - 1.0, how much unconscious is active
  deep_pattern_count: number; // marks at depth > 5
}
