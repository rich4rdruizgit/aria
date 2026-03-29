/**
 * ARIA — useEmergence hook
 *
 * Exposes emergence level and active influence count.
 * Does NOT expose content of deep sediment — that's the whole point.
 */

import { useMemo, useRef } from 'react';
import { useSedimentStore } from '@/features/sediment/stores/sediment-store';
import { EmergenceService } from '@/features/subconscious/services/emergence-service';

interface UseEmergenceReturn {
  /** How much the unconscious is active: 0.0 - 1.0 */
  emergenceLevel: number;
  /** Number of active unconscious influences (NOT their content) */
  activeInfluenceCount: number;
  /** Number of marks buried beyond conscious access */
  deepPatternCount: number;
}

export function useEmergence(): UseEmergenceReturn {
  const serviceRef = useRef(new EmergenceService());

  const sediment = useSedimentStore((state) => state.getFullDepth());

  return useMemo(() => {
    const state = serviceRef.current.checkEmergence(sediment);
    return {
      emergenceLevel: state.emergence_level,
      activeInfluenceCount: state.active_influences.length,
      deepPatternCount: state.deep_pattern_count,
    };
  }, [sediment]);
}
