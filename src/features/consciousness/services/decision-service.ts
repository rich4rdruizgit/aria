/**
 * ARIA — Decision Service (DEC-01 → DEC-08)
 *
 * Manages decision creation, resolution, and regret calculation.
 * Max 3 active decisions; 4th forces oldest deferred to default.
 */

import { createId, createTimestamp } from '@/types/common';
import type { DecisionId, Timestamp } from '@/types/common';
import type {
  DecisionPoint,
  DecisionOutcome,
  Option,
  Stakes,
} from '@/features/consciousness/types/decision.types';
import { normalizeToUnit } from '@/shared/utils/clamp';
import { eventBus } from '@/shared/events/event-bus';

const MAX_ACTIVE_DECISIONS = 3; // DEC-08

export class DecisionService {
  private activeDecisions: DecisionPoint[];
  private outcomes: DecisionOutcome[];

  constructor() {
    this.activeDecisions = [];
    this.outcomes = [];
  }

  createDecision(
    tension: string,
    options: Option[],
    stakes: Stakes,
    deadline: 'immediate' | 'deferred' = 'deferred',
  ): DecisionPoint {
    // If at capacity, force oldest deferred to default (DEC-08)
    if (this.activeDecisions.length >= MAX_ACTIVE_DECISIONS) {
      const oldestDeferredIdx = this.activeDecisions.findIndex(
        (d) => d.deadline === 'deferred' && !d.resolved,
      );

      if (oldestDeferredIdx !== -1) {
        this.forceDefaultResolution(this.activeDecisions[oldestDeferredIdx].id);
      } else {
        // Force oldest regardless
        const oldest = this.activeDecisions.find((d) => !d.resolved);
        if (oldest) {
          this.forceDefaultResolution(oldest.id);
        }
      }
    }

    const decision: DecisionPoint = {
      id: createId<'DecisionId'>(`dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      tension,
      options,
      stakes,
      deadline,
      resolved: false,
      timestamp: createTimestamp(),
    };

    this.activeDecisions.push(decision);

    eventBus.emit('decision:presented', { decision }, 'decision-service');

    return decision;
  }

  resolveDecision(decisionId: DecisionId, chosenOptionId: string): DecisionOutcome {
    const decision = this.activeDecisions.find((d) => d.id === decisionId);
    if (!decision) {
      throw new Error(`Decision ${decisionId} not found`);
    }

    const chosenOption = decision.options.find((o) => o.id === chosenOptionId);
    if (!chosenOption) {
      throw new Error(`Option ${chosenOptionId} not found in decision ${decisionId}`);
    }

    const unchosenOptions = decision.options.filter((o) => o.id !== chosenOptionId);
    const regretPotential = this.calculateRegret(decision, unchosenOptions);

    // Existential: closed paths = unchosen, irreversible (DEC-04)
    // Trivial: no closed paths
    const closedPaths = decision.stakes.level === 'trivial' ? [] : unchosenOptions;

    const outcome: DecisionOutcome = {
      decisionId,
      chosenOptionId,
      closedPaths,
      regret_potential: normalizeToUnit(regretPotential),
      marks_generated: this.generateMarks(decision, chosenOption),
      compass_influence: {
        angle: chosenOption.compass_pull,
        magnitude:
          decision.stakes.level === 'existential'
            ? 0.8
            : decision.stakes.level === 'significant'
              ? 0.4
              : 0.1,
      },
      timestamp: createTimestamp(),
    };

    // Mark decision as resolved
    decision.resolved = true;
    this.outcomes.push(outcome);

    // Remove from active
    this.activeDecisions = this.activeDecisions.filter((d) => d.id !== decisionId);

    eventBus.emit('decision:made', { outcome }, 'decision-service');

    return outcome;
  }

  forceDefaultResolution(decisionId: DecisionId): DecisionOutcome {
    const decision = this.activeDecisions.find((d) => d.id === decisionId);
    if (!decision) {
      throw new Error(`Decision ${decisionId} not found`);
    }

    // Default to first option
    const defaultOptionId = decision.options[0].id;
    const outcome = this.resolveDecision(decisionId, defaultOptionId);

    // Add 'defaulted' mark
    outcome.marks_generated.push('defaulted');

    return outcome;
  }

  getActiveDecisions(): DecisionPoint[] {
    return [...this.activeDecisions];
  }

  getOutcomes(): DecisionOutcome[] {
    return [...this.outcomes];
  }

  /** Calculate regret potential based on unchosen options, alignment, and stakes */
  private calculateRegret(decision: DecisionPoint, unchosenOptions: Option[]): number {
    if (unchosenOptions.length === 0) return 0;

    // Base regret from stakes level
    const stakesBase =
      decision.stakes.level === 'existential'
        ? 0.4
        : decision.stakes.level === 'significant'
          ? 0.2
          : 0.0;

    // Factor: how many unchosen options (more = more regret)
    const optionFactor = Math.min(unchosenOptions.length / 4, 1) * 0.3;

    // Factor: alignment of unchosen options (higher compass_pull of unchosen = more regret)
    const maxUnchosenPull = Math.max(...unchosenOptions.map((o) => Math.abs(o.compass_pull)));
    const alignmentFactor = Math.min(maxUnchosenPull / 45, 1) * 0.3;

    return stakesBase + optionFactor + alignmentFactor;
  }

  /** Generate mark labels based on the decision */
  private generateMarks(decision: DecisionPoint, chosenOption: Option): string[] {
    const marks: string[] = [`decision:${decision.stakes.level}`];

    if (chosenOption.disposition_formed) {
      marks.push(`disposition:${chosenOption.disposition_formed}`);
    }

    return marks;
  }
}
