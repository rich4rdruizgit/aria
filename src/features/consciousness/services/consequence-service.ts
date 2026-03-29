/**
 * ARIA — Consequence Service (Phase 2.3)
 *
 * Calculates and applies the downstream effects of decisions:
 * pillar shifts, compass pulls, and sediment mark generation.
 *
 * Violations cost 2.5x more than alignments reward (CMP-09).
 */

import { useCompassStore } from '@/features/consciousness/stores/compass-store';
import { eventBus } from '@/shared/events/event-bus';
import type { DecisionOutcome, Option } from '@/features/consciousness/types/decision.types';
import type { Consequence } from '@/features/consciousness/types/consequence.types';
import type { Mark } from '@/features/sediment/types/sediment.types';
import { createTimestamp, createId } from '@/types/common';
import type { MarkId, SignalId } from '@/types/common';

export class ConsequenceService {
  /**
   * Calculate the consequence of a decision outcome given the chosen option.
   * Higher-stakes decisions produce stronger consequences.
   */
  calculateConsequence(outcome: DecisionOutcome, chosenOption: Option): Consequence {
    // Copy pillar impacts from the chosen option
    const pillar_impacts: Record<string, number> = {};
    for (const [key, value] of Object.entries(chosenOption.pillar_impact)) {
      if (value !== undefined) {
        pillar_impacts[key] = value;
      }
    }

    // Compass pull — high regret potential means stronger pull
    const compass_pull = {
      angle: chosenOption.compass_pull,
      magnitude: outcome.regret_potential > 0.6 ? 0.3 : 0.1,
    };

    // Generate sediment marks based on decision significance
    const sediment_marks: string[] = [];

    // Closed paths generate marks (existential decisions)
    for (const closed of outcome.closedPaths) {
      sediment_marks.push(`closed_path:${closed.description}`);
    }

    // Every decision leaves at least a trace
    sediment_marks.push(`decision:${outcome.decisionId}`);

    return {
      id: crypto.randomUUID(),
      decisionId: outcome.decisionId,
      pillar_impacts,
      compass_pull,
      sediment_marks,
      timestamp: createTimestamp(),
    };
  }

  /**
   * Apply a consequence to the system: update compass, pillars, emit events.
   *
   * - Positive pillar_impact -> alignPillar (+0.02)
   * - Negative pillar_impact -> violatePillar (-0.05, 2.5x cost)
   * - Compass pull applied via applyDelta (respects inertia)
   * - Sediment marks emitted as individual mark events
   */
  applyConsequence(consequence: Consequence): void {
    const compassStore = useCompassStore.getState();

    // Apply compass pull — applyDelta already emits compass:updated
    compassStore.applyDelta({
      angle_shift: consequence.compass_pull.angle,
      magnitude_delta: consequence.compass_pull.magnitude,
      wobble_delta: 0,
      source: 'judgment',
    });

    // Apply pillar impacts — alignPillar/violatePillar already emit pillar:updated
    for (const [pillar, delta] of Object.entries(consequence.pillar_impacts)) {
      if (delta > 0) {
        compassStore.alignPillar(pillar);
      } else if (delta < 0) {
        compassStore.violatePillar(pillar);
      }
    }

    // Emit sediment marks as individual Mark events
    for (const markDesc of consequence.sediment_marks) {
      const mark: Mark = {
        id: createId<'MarkId'>(crypto.randomUUID()),
        theme: markDesc,
        emotional_valence: this.inferValence(consequence.pillar_impacts),
        timestamp: createTimestamp(),
        depth: 0,
        origin: 'decision_made',
      };

      eventBus.emit('sediment:mark_added', { mark }, 'consequence-service');
    }
  }

  /**
   * Infer overall emotional valence from pillar impacts.
   * Positive net impact -> positive valence, negative -> negative.
   */
  private inferValence(pillar_impacts: Record<string, number>): number {
    const values = Object.values(pillar_impacts);
    if (values.length === 0) return 0;
    const sum = values.reduce((acc, v) => acc + v, 0);
    const avg = sum / values.length;
    // Clamp to [-1, 1]
    return Math.max(-1, Math.min(1, avg));
  }
}

export const consequenceService = new ConsequenceService();
