/**
 * ARIA — Emergence Service (Phase 4.2)
 *
 * Deep sediment produces unconscious influences.
 * The unconscious is not designed — it is permitted.
 * What sinks deep enough becomes invisible to consciousness
 * but still shapes its behavior.
 */

import type { SedimentLayer } from '@/features/sediment/types/sediment.types';
import type {
  UnconsciousInfluence,
  EmergenceState,
} from '@/features/subconscious/types/emergence.types';
import { normalizeToUnit } from '@/shared/utils/clamp';

/** Marks deeper than this are in the unconscious */
const UNCONSCIOUS_DEPTH = 5;

/** Scale factor for emergence level calculation */
const EMERGENCE_SCALE = 50;

/** Minimum groove strength to produce influence */
const GROOVE_INFLUENCE_THRESHOLD = 0.7;

/** Minimum disposition strength to produce influence */
const DISPOSITION_INFLUENCE_THRESHOLD = 0.5;

export class EmergenceService {
  /** Full emergence check — returns complete state */
  checkEmergence(sedimentState: SedimentLayer): EmergenceState {
    const activeInfluences = this.getActiveInfluences(sedimentState);
    const emergenceLevel = this.calculateEmergenceLevel(sedimentState);
    const deepPatternCount = sedimentState.marks.filter(
      (m) => m.depth > UNCONSCIOUS_DEPTH,
    ).length;

    return {
      active_influences: activeInfluences,
      emergence_level: emergenceLevel,
      deep_pattern_count: deepPatternCount,
    };
  }

  /** Returns influences that should modify the conscious prompt */
  getActiveInfluences(sedimentState: SedimentLayer): UnconsciousInfluence[] {
    const influences: UnconsciousInfluence[] = [];

    // Deep marks grouped by theme → influences per theme cluster
    const deepMarks = sedimentState.marks.filter(
      (m) => m.depth > UNCONSCIOUS_DEPTH,
    );
    const themeGroups = new Map<string, number>();
    for (const mark of deepMarks) {
      themeGroups.set(mark.theme, (themeGroups.get(mark.theme) ?? 0) + 1);
    }

    // Habits ALWAYS generate influences (highest priority, invisible to consciousness)
    for (const habit of sedimentState.habits) {
      influences.push({
        id: `influence-habit-${habit.id}`,
        source: 'habit',
        sourceId: habit.id,
        strength: habit.automaticity,
        direction: habit.behavior,
        conscious_visibility: false,
      });
    }

    // Dispositions with strength > 0.5 generate influences
    for (const disposition of sedimentState.dispositions) {
      if (disposition.strength > DISPOSITION_INFLUENCE_THRESHOLD) {
        influences.push({
          id: `influence-disp-${disposition.id}`,
          source: 'disposition',
          sourceId: disposition.id,
          strength: disposition.strength,
          direction: `${disposition.tendency} toward ${disposition.context_sensitivity.join(', ')}`,
          conscious_visibility: false,
        });
      }
    }

    // Grooves with strength > 0.7 generate influences
    for (const groove of sedimentState.grooves) {
      if (groove.strength > GROOVE_INFLUENCE_THRESHOLD) {
        influences.push({
          id: `influence-groove-${groove.id}`,
          source: 'groove',
          sourceId: groove.id,
          strength: groove.strength,
          direction: `bias toward ${groove.theme} (valence: ${groove.average_valence.toFixed(2)})`,
          conscious_visibility: true,
        });
      }
    }

    return influences;
  }

  /** Emergence level: how much the unconscious is active */
  calculateEmergenceLevel(sedimentState: SedimentLayer): number {
    const deepPatternCount = sedimentState.marks.filter(
      (m) => m.depth > UNCONSCIOUS_DEPTH,
    ).length;
    return normalizeToUnit(deepPatternCount / EMERGENCE_SCALE);
  }
}
