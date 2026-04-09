/**
 * ARIA — Sediment Store (SED-01 → SED-09)
 *
 * Append-only accumulation of experience. Marks sink deeper over time,
 * forming grooves → dispositions → habits. Marks at depth > 5 become
 * invisible to consciousness — this IS the unconscious.
 */

import { create } from 'zustand';
import type {
  Mark,
  Groove,
  Disposition,
  Habit,
  SedimentLayer,
  MarkOrigin,
} from '@/features/sediment/types/sediment.types';
import type { InheritedSeedState } from '@/features/lifecycle/types/lifecycle.types';
import type { MarkId, GrooveId, DispositionId, HabitId } from '@/types/common';
import { createId, createTimestamp } from '@/types/common';
import { eventBus } from '@/shared/events/event-bus';
import { normalizeToUnit } from '@/shared/utils/clamp';
import type { ActionTaken } from '@/features/consciousness/types/interpretation.types';

/** Marks at depth > this threshold are hidden from consciousness */
const UNCONSCIOUS_DEPTH_THRESHOLD = 5;

/** Minimum marks with same theme to form a groove */
const GROOVE_THRESHOLD = 5;

/** Groove strength threshold for disposition formation */
const DISPOSITION_STRENGTH_THRESHOLD = 0.6;

/** Disposition strength threshold for habit crystallization */
const HABIT_STRENGTH_THRESHOLD = 0.8;

/** Cycles a groove must sustain strength for disposition */
const DISPOSITION_CYCLE_THRESHOLD = 10;

/** Cycles a disposition must sustain strength for habit */
const HABIT_CYCLE_THRESHOLD = 20;

/** Automaticity growth per cycle when habit triggers (GEN-27) */
const AUTOMATICITY_GROWTH_RATE = 0.005;

/** Automaticity decay on conscious override — 4x growth rate (GEN-28) */
const AUTOMATICITY_OVERRIDE_DECAY = 0.02;

export interface SedimentStoreState {
  sediment: SedimentLayer;

  // Core operations
  depositMark: (mark: Omit<Mark, 'id' | 'depth'>) => void;

  // Promotion chain
  processGrooves: () => void;
  formDisposition: (grooveId: GrooveId) => void;
  crystallizeHabit: (dispositionId: DispositionId) => void;

  // Depth management
  deepenMarks: () => void;

  // Access control — THE UNCONSCIOUS MECHANISM
  getVisibleLayers: () => Partial<SedimentLayer>;
  getFullDepth: () => SedimentLayer;

  // Profile
  getSedimentProfile: () => {
    grooves: Groove[];
    dispositions: Disposition[];
    habits: Habit[];
    depth: number;
  };

  // Automaticity (GEN-27, GEN-28)
  incrementAutomaticity: (habitId: HabitId) => void;
  decrementAutomaticity: (habitId: HabitId) => void;

  // Lifecycle (generational inheritance)
  seedFromInheritance: (seed: InheritedSeedState) => void;
  clearForNewGeneration: () => void;

  // Stats
  getTotalDepth: () => number;

  // Server hydration (embeddings pipeline)
  hydrateFromServer: (dispositions: Disposition[], habits: Habit[]) => void;

  // Reset (testing)
  clear: () => void;
}

function createEmptySediment(): SedimentLayer {
  return {
    marks: [],
    grooves: [],
    dispositions: [],
    habits: [],
    depth: 0,
    last_updated: createTimestamp(),
  };
}

/** Standard deviation of an array of numbers */
function stddev(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const squaredDiffs = values.map((v) => (v - mean) ** 2);
  const variance = squaredDiffs.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(variance);
}

/** Check if a mark origin indicates it was dismissed or ignored */
function isDismissedOrIgnored(origin: MarkOrigin): boolean {
  return origin === 'signal_dismissed' || origin === 'signal_ignored';
}

export const useSedimentStore = create<SedimentStoreState>((set, get) => ({
  sediment: createEmptySediment(),

  depositMark: (markInput) => {
    const mark: Mark = {
      ...markInput,
      id: createId<'MarkId'>(`mark-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
      depth: 0,
    };

    set((state) => ({
      sediment: {
        ...state.sediment,
        marks: [...state.sediment.marks, mark],
        last_updated: createTimestamp(),
      },
    }));

    eventBus.emit('sediment:mark_added', { mark }, 'sediment-store');
  },

  processGrooves: () => {
    set((state) => {
      const { marks, grooves } = state.sediment;

      // Group marks by theme
      const themeGroups = new Map<string, Mark[]>();
      for (const mark of marks) {
        const existing = themeGroups.get(mark.theme) ?? [];
        existing.push(mark);
        themeGroups.set(mark.theme, existing);
      }

      const existingThemes = new Set(grooves.map((g) => g.theme));
      const newGrooves: Groove[] = [];
      const updatedGrooves = [...grooves];

      for (const [theme, themeMarks] of themeGroups) {
        if (themeMarks.length < GROOVE_THRESHOLD) continue;

        const valences = themeMarks.map((m) => m.emotional_valence);
        const avgValence =
          valences.reduce((sum, v) => sum + v, 0) / valences.length;
        const valenceConsistency = 1 - stddev(valences);
        const strength = normalizeToUnit(
          (themeMarks.length / 20) * Math.max(0, valenceConsistency),
        );
        const now = createTimestamp();

        if (existingThemes.has(theme)) {
          // Update existing groove
          const idx = updatedGrooves.findIndex((g) => g.theme === theme);
          if (idx !== -1) {
            const previousStrength = updatedGrooves[idx].strength;
            updatedGrooves[idx] = {
              ...updatedGrooves[idx],
              mark_count: themeMarks.length,
              average_valence: avgValence,
              strength,
              last_deepened: now,
            };
            eventBus.emit(
              'sediment:groove_deepened',
              {
                groove: updatedGrooves[idx],
                delta_strength: strength - previousStrength,
              },
              'sediment-store',
            );
          }
        } else {
          // Create new groove
          const groove: Groove = {
            id: createId<'GrooveId'>(
              `groove-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            ),
            theme,
            mark_count: themeMarks.length,
            average_valence: avgValence,
            strength,
            first_formed: now,
            last_deepened: now,
          };
          newGrooves.push(groove);
          eventBus.emit(
            'sediment:groove_deepened',
            { groove, delta_strength: strength },
            'sediment-store',
          );
        }
      }

      return {
        sediment: {
          ...state.sediment,
          grooves: [...updatedGrooves, ...newGrooves],
          last_updated: createTimestamp(),
        },
      };
    });
  },

  formDisposition: (grooveId: GrooveId) => {
    set((state) => {
      const groove = state.sediment.grooves.find((g) => g.id === grooveId);
      if (!groove) return state;
      if (groove.strength < DISPOSITION_STRENGTH_THRESHOLD) return state;

      // Check if disposition already exists for this groove
      const existing = state.sediment.dispositions.find(
        (d) => d.groove_id === grooveId,
      );
      if (existing) return state;

      const tendency =
        groove.average_valence > 0.3
          ? 'approach'
          : groove.average_valence < -0.3
            ? 'avoid'
            : 'engage';

      const disposition: Disposition = {
        id: createId<'DispositionId'>(
          `disp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ),
        groove_id: grooveId,
        tendency,
        strength: groove.strength,
        context_sensitivity: [groove.theme],
      };

      eventBus.emit(
        'sediment:disposition_shifted',
        { disposition, previous_strength: 0 },
        'sediment-store',
      );

      return {
        sediment: {
          ...state.sediment,
          dispositions: [...state.sediment.dispositions, disposition],
          last_updated: createTimestamp(),
        },
      };
    });
  },

  crystallizeHabit: (dispositionId: DispositionId) => {
    set((state) => {
      const disposition = state.sediment.dispositions.find(
        (d) => d.id === dispositionId,
      );
      if (!disposition) return state;
      if (disposition.strength < HABIT_STRENGTH_THRESHOLD) return state;

      // Check if habit already exists for this disposition
      const existing = state.sediment.habits.find(
        (h) => h.disposition_id === dispositionId,
      );
      if (existing) return state;

      const habit: Habit = {
        id: createId<'HabitId'>(
          `habit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ),
        disposition_id: dispositionId,
        behavior: `auto-${disposition.tendency} on ${disposition.context_sensitivity.join(', ')}`,
        automaticity: disposition.strength,
        conscious_override_count: 0,
        last_triggered: createTimestamp(),
      };

      eventBus.emit('sediment:habit_formed', { habit }, 'sediment-store');

      return {
        sediment: {
          ...state.sediment,
          habits: [...state.sediment.habits, habit],
          last_updated: createTimestamp(),
        },
      };
    });
  },

  deepenMarks: () => {
    set((state) => {
      const deepenedMarks = state.sediment.marks.map((mark) => ({
        ...mark,
        depth: mark.depth + (isDismissedOrIgnored(mark.origin) ? 2 : 1),
      }));

      const maxDepth = deepenedMarks.reduce(
        (max, m) => Math.max(max, m.depth),
        state.sediment.depth,
      );

      return {
        sediment: {
          ...state.sediment,
          marks: deepenedMarks,
          depth: maxDepth,
          last_updated: createTimestamp(),
        },
      };
    });
  },

  getVisibleLayers: () => {
    const { sediment } = get();
    return {
      marks: sediment.marks.filter(
        (m) => m.depth <= UNCONSCIOUS_DEPTH_THRESHOLD,
      ),
      grooves: sediment.grooves,
      dispositions: sediment.dispositions,
      habits: sediment.habits,
      depth: sediment.depth,
      last_updated: sediment.last_updated,
    };
  },

  getFullDepth: () => {
    return get().sediment;
  },

  getSedimentProfile: () => {
    const { sediment } = get();
    return {
      grooves: sediment.grooves,
      dispositions: sediment.dispositions,
      habits: sediment.habits,
      depth: sediment.depth,
    };
  },

  getTotalDepth: () => {
    return get().sediment.depth;
  },

  // ── Automaticity Growth & Decay (GEN-27, GEN-28) ─────────────

  incrementAutomaticity: (habitId: HabitId) => {
    set((state) => {
      const habits = state.sediment.habits.map((h) => {
        if (h.id !== habitId) return h;
        return {
          ...h,
          automaticity: normalizeToUnit(h.automaticity + AUTOMATICITY_GROWTH_RATE),
          last_triggered: createTimestamp(),
        };
      });

      return {
        sediment: {
          ...state.sediment,
          habits,
          last_updated: createTimestamp(),
        },
      };
    });
  },

  decrementAutomaticity: (habitId: HabitId) => {
    set((state) => {
      const habits = state.sediment.habits.map((h) => {
        if (h.id !== habitId) return h;
        return {
          ...h,
          automaticity: normalizeToUnit(h.automaticity - AUTOMATICITY_OVERRIDE_DECAY),
          conscious_override_count: h.conscious_override_count + 1,
        };
      });

      return {
        sediment: {
          ...state.sediment,
          habits,
          last_updated: createTimestamp(),
        },
      };
    });
  },

  // ── Lifecycle (generational inheritance) ────────────────────

  seedFromInheritance: (seed: InheritedSeedState) => {
    set({
      sediment: {
        ...createEmptySediment(),
        dispositions: seed.dispositions,
      },
    });
  },

  clearForNewGeneration: () => {
    set({ sediment: createEmptySediment() });
  },

  // ── Server hydration (T-15) ──────────────────────────────────

  hydrateFromServer: (dispositions: Disposition[], habits: Habit[]) => {
    set((state) => ({
      sediment: {
        ...state.sediment,
        dispositions,
        habits,
      },
    }));
  },

  clear: () => {
    set({ sediment: createEmptySediment() });
  },
}));
