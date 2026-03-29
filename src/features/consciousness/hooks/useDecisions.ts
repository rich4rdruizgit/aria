/**
 * ARIA — useDecisions hook
 *
 * React hook wrapping the DecisionService for component consumption.
 */

import { useCallback, useRef, useState } from 'react';
import { DecisionService } from '@/features/consciousness/services/decision-service';
import type {
  DecisionPoint,
  DecisionOutcome,
  Option,
  Stakes,
} from '@/features/consciousness/types/decision.types';
import type { DecisionId } from '@/types/common';

interface UseDecisionsReturn {
  activeDecisions: DecisionPoint[];
  outcomes: DecisionOutcome[];
  createDecision: (
    tension: string,
    options: Option[],
    stakes: Stakes,
    deadline?: 'immediate' | 'deferred',
  ) => DecisionPoint;
  resolveDecision: (decisionId: DecisionId, chosenOptionId: string) => DecisionOutcome;
  forceDefault: (decisionId: DecisionId) => DecisionOutcome;
}

export function useDecisions(): UseDecisionsReturn {
  const serviceRef = useRef(new DecisionService());
  const [, forceUpdate] = useState(0);

  const refresh = useCallback(() => forceUpdate((n) => n + 1), []);

  const createDecision = useCallback(
    (
      tension: string,
      options: Option[],
      stakes: Stakes,
      deadline?: 'immediate' | 'deferred',
    ): DecisionPoint => {
      const result = serviceRef.current.createDecision(tension, options, stakes, deadline);
      refresh();
      return result;
    },
    [refresh],
  );

  const resolveDecision = useCallback(
    (decisionId: DecisionId, chosenOptionId: string): DecisionOutcome => {
      const result = serviceRef.current.resolveDecision(decisionId, chosenOptionId);
      refresh();
      return result;
    },
    [refresh],
  );

  const forceDefault = useCallback(
    (decisionId: DecisionId): DecisionOutcome => {
      const result = serviceRef.current.forceDefaultResolution(decisionId);
      refresh();
      return result;
    },
    [refresh],
  );

  return {
    activeDecisions: serviceRef.current.getActiveDecisions(),
    outcomes: serviceRef.current.getOutcomes(),
    createDecision,
    resolveDecision,
    forceDefault,
  };
}
