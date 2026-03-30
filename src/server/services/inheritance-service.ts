/**
 * ARIA -- Inheritance Engine (GEN-16 -> GEN-22)
 *
 * Pure functions that extract inheritable traits from a dying generation,
 * apply mutation, and produce seed state for the next generation.
 *
 * No side effects, no DB calls, no LLM calls.
 * Input: snapshot of dying generation's state
 * Output: InheritedSeedState ready to initialize new generation
 *
 * Randomness is injectable for deterministic testing.
 */

import type {
  CompassState,
  PillarState,
  PillarValue,
} from '@/features/consciousness/types/compass.types';
import type { Disposition } from '@/features/sediment/types/sediment.types';
import type {
  DyingGenerationSnapshot,
  InheritedSeedState,
  MutationRecord,
} from '@/features/lifecycle/types/lifecycle.types';
import { normalizeToUnit } from '@/shared/utils/clamp';

// -- Inheritance constants (GEN-18, GEN-20, GEN-21) ----------------

/** persistence_chance = strength * this factor */
const PERSISTENCE_STRENGTH_FACTOR = 0.8;

/** Surviving disposition strength = parent * random(MIN, MAX) */
const SURVIVING_STRENGTH_MIN = 0.6;
const SURVIVING_STRENGTH_MAX = 0.9;

/** Compass angle drift range in degrees: +/- this value (GEN-20 spec) */
const COMPASS_ANGLE_DRIFT = 30;

/** Compass reset values for newborn generation */
const NEWBORN_MAGNITUDE = 0.3;
const NEWBORN_INERTIA = 0.1;
const NEWBORN_COHERENCE = 0.8;

/** Pillar baseline decay range: parent_current * random(MIN, MAX) */
const PILLAR_DECAY_MIN = 0.7;
const PILLAR_DECAY_MAX = 0.9;

/** Minimum current value for an emergent pillar to be inherited */
const EMERGENT_PILLAR_THRESHOLD = 0.3;

/** The four seed pillars that MUST always be present */
const SEED_PILLARS = ['self', 'temporal', 'consequences', 'agency'] as const;

// -- Random number generator type (injectable for testing) ----------

/** Returns a number in [0, 1) -- same contract as Math.random() */
export type RandomFn = () => number;

// -- InheritanceService ---------------------------------------------

export class InheritanceService {
  private random: RandomFn;

  /**
   * @param random - Injectable RNG for deterministic testing.
   *                 Defaults to Math.random.
   */
  constructor(random: RandomFn = Math.random) {
    this.random = random;
  }

  /**
   * Extract inheritable traits from dying generation and produce
   * mutated seed state for the next generation.
   *
   * Pure function -- no side effects, no DB, no LLM.
   */
  inherit(snapshot: DyingGenerationSnapshot): InheritedSeedState {
    const mutationLog: MutationRecord[] = [];

    const dispositions = this.inheritDispositions(
      snapshot.dispositions,
      mutationLog,
    );

    const compass = this.inheritCompass(snapshot.compass, mutationLog);

    const pillars = this.inheritPillars(snapshot.pillars, mutationLog);

    // Habits: inherited only if their parent disposition survived (GEN-19)
    // Habits are NOT in InheritedSeedState -- they are reconstructed from
    // surviving dispositions in the rebirth flow. The seed state carries
    // only dispositions; habit creation is handled by the lifecycle service
    // when seeding the new generation.

    return {
      compass,
      pillars,
      dispositions,
      mutation_log: mutationLog,
    };
  }

  // -- Disposition Inheritance (GEN-18) -----------------------------

  /**
   * Each disposition has persistence_chance = strength * 0.8.
   * Surviving dispositions are weakened: child_strength = parent * random(0.6, 0.9).
   * Tendency and context_sensitivity carry over unchanged.
   * Dead dispositions are still logged in mutation_log.
   */
  private inheritDispositions(
    dispositions: Disposition[],
    log: MutationRecord[],
  ): Disposition[] {
    const surviving: Disposition[] = [];

    for (const d of dispositions) {
      const persistenceChance = d.strength * PERSISTENCE_STRENGTH_FACTOR;
      const roll = this.random();
      const survives = roll < persistenceChance;

      if (survives) {
        const strengthFactor = this.randomInRange(
          SURVIVING_STRENGTH_MIN,
          SURVIVING_STRENGTH_MAX,
        );
        const childStrength = normalizeToUnit(d.strength * strengthFactor);

        surviving.push({
          ...d,
          strength: childStrength,
        });

        log.push({
          trait_type: 'disposition',
          trait_id: d.id as string,
          parent_value: d.strength,
          child_value: childStrength,
          survived: true,
          mutation_type: 'weakened',
        });
      } else {
        log.push({
          trait_type: 'disposition',
          trait_id: d.id as string,
          parent_value: d.strength,
          child_value: 0,
          survived: false,
          mutation_type: 'died',
        });
      }
    }

    return surviving;
  }

  // -- Compass Inheritance (GEN-20) ---------------------------------

  /**
   * Inherit compass angle as bias from parent, reset dynamics.
   *
   * Per spec (GEN-20):
   * - angle = parent's final angle +/- random(-30, +30) degrees, wrapped [0, 360)
   * - magnitude = 0.3 (reset)
   * - inertia = 0.1 (near-zero -- fresh start)
   * - coherence = 0.8 (healthy default)
   * - direction = "unoriented" (child must find its own direction)
   * - drift_rate = 0.0
   *
   * NOTE: Design document specified +/-15 degrees and inheriting parent direction.
   * We follow the spec (GEN-20) which says +/-30 degrees and direction="unoriented".
   */
  private inheritCompass(
    parentCompass: CompassState,
    log: MutationRecord[],
  ): Partial<CompassState> {
    const angleDrift = (this.random() - 0.5) * 2 * COMPASS_ANGLE_DRIFT;
    const rawAngle = parentCompass.angle + angleDrift;
    const childAngle = ((rawAngle % 360) + 360) % 360;

    log.push({
      trait_type: 'compass_bias',
      trait_id: 'angle',
      parent_value: parentCompass.angle,
      child_value: childAngle,
      survived: true,
      mutation_type: 'drift',
    });

    return {
      direction: 'unoriented',
      angle: childAngle,
      magnitude: NEWBORN_MAGNITUDE,
      inertia: NEWBORN_INERTIA,
      coherence: NEWBORN_COHERENCE,
      drift_rate: 0,
      symbol: '',
      pull: '',
    };
  }

  // -- Pillar Inheritance (GEN-21) ----------------------------------

  /**
   * Pillar baselines inherited from parent's final current values with decay.
   *
   * Per spec (GEN-21):
   * - baseline = parent's final current value * random(0.7, 0.9)
   * - current = new baseline (start at baseline)
   * - momentum = 0.0
   * - last_judgment_impact = 0.0
   *
   * All 4 seed pillars MUST always be present.
   * Emergent pillars inherited only if current >= 0.3.
   */
  private inheritPillars(
    parentPillars: PillarState,
    log: MutationRecord[],
  ): PillarState {
    const result = {} as PillarState;
    const seedPillarSet = new Set<string>(SEED_PILLARS);

    for (const [key, value] of Object.entries(parentPillars)) {
      // Skip non-PillarValue entries
      if (typeof value !== 'object' || value === null || !('baseline' in value)) {
        continue;
      }

      const pillarValue = value as PillarValue;
      const isSeedPillar = seedPillarSet.has(key);

      // Emergent pillars only inherited if current >= threshold
      if (!isSeedPillar && pillarValue.current < EMERGENT_PILLAR_THRESHOLD) {
        log.push({
          trait_type: 'pillar_baseline',
          trait_id: key,
          parent_value: pillarValue.current,
          child_value: 0,
          survived: false,
          mutation_type: 'died',
        });
        continue;
      }

      const decayFactor = this.randomInRange(PILLAR_DECAY_MIN, PILLAR_DECAY_MAX);
      const childBaseline = normalizeToUnit(pillarValue.current * decayFactor);

      result[key] = {
        current: childBaseline,
        baseline: childBaseline,
        momentum: 0,
        last_judgment_impact: 0,
      };

      log.push({
        trait_type: 'pillar_baseline',
        trait_id: key,
        parent_value: pillarValue.current,
        child_value: childBaseline,
        survived: true,
        mutation_type: 'noise',
      });
    }

    // Ensure all 4 seed pillars are present even if parent somehow lacked them
    for (const seedKey of SEED_PILLARS) {
      if (!(seedKey in result)) {
        const defaultBaseline = 0.05;
        result[seedKey] = {
          current: defaultBaseline,
          baseline: defaultBaseline,
          momentum: 0,
          last_judgment_impact: 0,
        };

        log.push({
          trait_type: 'pillar_baseline',
          trait_id: seedKey,
          parent_value: 0,
          child_value: defaultBaseline,
          survived: true,
          mutation_type: 'noise',
        });
      }
    }

    return result;
  }

  // -- Helpers ------------------------------------------------------

  /** Random number in [min, max) using the injectable RNG */
  private randomInRange(min: number, max: number): number {
    return min + this.random() * (max - min);
  }
}
