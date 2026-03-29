/**
 * ARIA — useCompass hook
 *
 * React hook wrapping the compass store for component consumption.
 */

import { useCompassStore } from '@/features/consciousness/stores/compass-store';
import type { CompassState, PillarValue, CompassDelta } from '@/features/consciousness/types/compass.types';

interface UseCompassReturn {
  compass: CompassState;
  pillars: [string, PillarValue][];
  updateDirection: (pull: number, angle: number) => void;
  alignPillar: (key: string) => void;
  violatePillar: (key: string) => void;
  resumeSession: () => void;
  applyDelta: (delta: CompassDelta) => void;
}

export function useCompass(): UseCompassReturn {
  const compass = useCompassStore((s) => s.compass);
  const getActivePillars = useCompassStore((s) => s.getActivePillars);
  const updateDirection = useCompassStore((s) => s.updateDirection);
  const alignPillar = useCompassStore((s) => s.alignPillar);
  const violatePillar = useCompassStore((s) => s.violatePillar);
  const resumeSession = useCompassStore((s) => s.resumeSession);
  const applyDelta = useCompassStore((s) => s.applyDelta);

  return {
    compass,
    pillars: getActivePillars(),
    updateDirection,
    alignPillar,
    violatePillar,
    resumeSession,
    applyDelta,
  };
}
