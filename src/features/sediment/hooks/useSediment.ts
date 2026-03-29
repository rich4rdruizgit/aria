/**
 * ARIA — useSediment hook
 *
 * Exposes ONLY visible layers (depth <= 5) to consciousness.
 * Deep marks are hidden — this IS the unconscious boundary.
 */

import { useSedimentStore } from '@/features/sediment/stores/sediment-store';

interface UseSedimentReturn {
  /** Visible marks, grooves, dispositions, habits (depth <= 5 marks only) */
  visibleLayers: ReturnType<ReturnType<typeof useSedimentStore.getState>['getVisibleLayers']>;
  /** Total depth indicator — a number, no content from deep marks */
  totalDepth: number;
  /** Whether sediment is actively accumulating (has marks) */
  isActive: boolean;
}

export function useSediment(): UseSedimentReturn {
  const visibleLayers = useSedimentStore((state) => {
    const visible = state.getVisibleLayers();
    return visible;
  });

  const totalDepth = useSedimentStore((state) => state.getTotalDepth());

  const isActive = useSedimentStore(
    (state) => state.sediment.marks.length > 0,
  );

  return {
    visibleLayers,
    totalDepth,
    isActive,
  };
}
