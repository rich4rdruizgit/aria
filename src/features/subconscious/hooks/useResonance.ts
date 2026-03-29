/**
 * ARIA — useResonance hook
 *
 * React hook exposing resonance checking to components.
 */

import { useCallback, useRef, useState } from 'react';
import { ResonanceService } from '@/features/subconscious/services/resonance-service';
import type {
  ResonanceConfig,
  ResonanceEvent,
  ResonancePattern,
  ResonanceTrigger,
} from '@/features/subconscious/types/resonance.types';

interface ResonanceContext {
  sedimentDepth: number;
  timeSinceLastActivation: number;
  activeTensions: number;
  compassCoherence: number;
}

interface UseResonanceReturn {
  lastEvent: ResonanceEvent | null;
  history: ResonanceEvent[];
  checkResonance: (
    event: { trigger: ResonanceTrigger; content: string },
    patterns: ResonancePattern[],
    context: ResonanceContext,
  ) => ResonanceEvent;
}

export function useResonance(config?: Partial<ResonanceConfig>): UseResonanceReturn {
  const serviceRef = useRef(new ResonanceService(config));
  const [lastEvent, setLastEvent] = useState<ResonanceEvent | null>(null);

  const checkResonance = useCallback(
    (
      event: { trigger: ResonanceTrigger; content: string },
      patterns: ResonancePattern[],
      context: ResonanceContext,
    ): ResonanceEvent => {
      const result = serviceRef.current.checkResonance(event, patterns, context);
      setLastEvent(result);
      return result;
    },
    [],
  );

  return {
    lastEvent,
    history: serviceRef.current.getHistory(),
    checkResonance,
  };
}
