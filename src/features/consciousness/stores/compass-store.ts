/**
 * ARIA — Compass Store (CMP-01 → CMP-11)
 *
 * The compass is ARIA's internal orientation derived from pillars,
 * sediment, and judgment cycles. Inertia resists sudden changes.
 */

import { create } from 'zustand';
import type {
  CompassState,
  CompassDelta,
  PillarValue,
  PillarState,
} from '@/features/consciousness/types/compass.types';
import { createTimestamp } from '@/types/common';
import { clamp, normalizeToUnit } from '@/shared/utils/clamp';
import { eventBus } from '@/shared/events/event-bus';

const MAX_PILLARS = 7;
const SEED_PILLARS = ['self', 'temporal', 'consequences', 'agency'] as const;
const MAX_DIRECTION_CHANGE_BASE = 15; // degrees per update
const ALIGN_REWARD = 0.02;   // CMP-09
const VIOLATE_COST = 0.05;   // CMP-09: 2.5x cost
const SESSION_RESUME_INERTIA = 0.1; // CMP-10
const STABILITY_INERTIA_GAIN = 0.005; // CMP-03: small inertia gain on stable updates

export const DEFAULT_PILLAR_VALUE: PillarValue = {
  current: 0.05,
  baseline: 0.05,
  momentum: 0,
  last_judgment_impact: 0,
};

export const DEFAULT_COMPASS: CompassState = {
  direction: 'unoriented',
  magnitude: 0.5,
  symbol: '',
  pull: '',
  angle: 0,
  inertia: 0.3,
  coherence: 0.5,
  drift_rate: 0,
  last_calibration: createTimestamp(),
  history: [],
};

function createDefaultPillars(): PillarState {
  return {
    self: { ...DEFAULT_PILLAR_VALUE },
    temporal: { ...DEFAULT_PILLAR_VALUE },
    consequences: { ...DEFAULT_PILLAR_VALUE },
    agency: { ...DEFAULT_PILLAR_VALUE },
  };
}

export interface CompassStoreState {
  compass: CompassState;
  pillars: PillarState;
  updateDirection: (pull: number, angle: number) => void;
  updatePillar: (key: string, delta: number) => void;
  violatePillar: (key: string) => void;
  alignPillar: (key: string) => void;
  restorePillars: (pillars: PillarState) => void;
  resumeSession: () => void;
  applyDelta: (delta: CompassDelta) => void;
  getActivePillars: () => [string, PillarValue][];
  reset: () => void;
}

export const useCompassStore = create<CompassStoreState>((set, get) => ({
  compass: { ...DEFAULT_COMPASS },
  pillars: createDefaultPillars(),

  updateDirection: (pull: number, targetAngle: number) => {
    set((state) => {
      const { compass } = state;
      const maxChange = MAX_DIRECTION_CHANGE_BASE * (1 - compass.inertia);

      // Calculate desired shift
      let angleDiff = targetAngle - compass.angle;
      // Normalize to [-180, 180]
      while (angleDiff > 180) angleDiff -= 360;
      while (angleDiff < -180) angleDiff += 360;

      // Apply pull factor and cap by inertia
      const actualShift = clamp(angleDiff * pull, -maxChange, maxChange);
      let newAngle = (compass.angle + actualShift) % 360;
      if (newAngle < 0) newAngle += 360;

      // CMP-03: Stable compass (small changes) increases inertia
      const isStable = Math.abs(actualShift) < maxChange * 0.5;
      const inertiaGain = isStable ? STABILITY_INERTIA_GAIN : 0;
      const newInertia = normalizeToUnit(compass.inertia + inertiaGain);

      const newMagnitude = normalizeToUnit(compass.magnitude + (pull - 0.5) * 0.1);

      const newCompass: CompassState = {
        ...compass,
        angle: newAngle,
        magnitude: newMagnitude,
        inertia: newInertia,
        drift_rate: Math.abs(actualShift),
        last_calibration: createTimestamp(),
      };

      eventBus.emit(
        'compass:updated',
        {
          delta: {
            angle_shift: actualShift,
            magnitude_delta: newMagnitude - compass.magnitude,
            wobble_delta: 0,
            source: 'judgment',
          },
          new_angle: newAngle,
          new_magnitude: newMagnitude,
        },
        'compass-store',
      );

      return { compass: newCompass };
    });
  },

  updatePillar: (key: string, delta: number) => {
    set((state) => {
      const pillars = { ...state.pillars };

      // Check if pillar exists
      if (pillars[key]) {
        const pillar = { ...pillars[key] };
        pillar.current = normalizeToUnit(pillar.current + delta);
        pillar.momentum = delta;
        pillar.last_judgment_impact = delta;
        pillars[key] = pillar;
      } else {
        // Check max pillar limit (CMP-06)
        const activePillars = Object.keys(pillars).filter(
          (k) => typeof pillars[k] === 'object' && pillars[k] !== null && 'current' in (pillars[k] as object),
        );
        if (activePillars.length >= MAX_PILLARS) return state;

        pillars[key] = {
          current: normalizeToUnit(0.5 + delta),
          baseline: 0.5,
          momentum: delta,
          last_judgment_impact: delta,
        };
      }

      eventBus.emit(
        'pillar:updated',
        {
          pillar: key,
          new_value: pillars[key].current,
          delta,
          source: 'judgment',
        },
        'compass-store',
      );

      return { pillars };
    });
  },

  violatePillar: (key: string) => {
    const { updatePillar } = get();
    updatePillar(key, -VIOLATE_COST);
  },

  alignPillar: (key: string) => {
    const { updatePillar } = get();
    updatePillar(key, ALIGN_REWARD);
  },

  restorePillars: (pillars: PillarState) => {
    set({ pillars });
  },

  resumeSession: () => {
    set((state) => ({
      compass: {
        ...state.compass,
        inertia: normalizeToUnit(state.compass.inertia + SESSION_RESUME_INERTIA),
      },
    }));
  },

  applyDelta: (delta: CompassDelta) => {
    set((state) => {
      const { compass } = state;
      let newAngle = (compass.angle + delta.angle_shift) % 360;
      if (newAngle < 0) newAngle += 360;

      const newMagnitude = normalizeToUnit(compass.magnitude + delta.magnitude_delta);

      const newCompass: CompassState = {
        ...compass,
        angle: newAngle,
        magnitude: newMagnitude,
        direction: delta.new_direction ?? compass.direction,
        symbol: delta.new_symbol ?? compass.symbol,
        pull: delta.new_pull ?? compass.pull,
        last_calibration: createTimestamp(),
        history: [
          ...compass.history,
          {
            direction: compass.direction,
            magnitude: compass.magnitude,
            angle: compass.angle,
            timestamp: createTimestamp(),
          },
        ],
      };

      eventBus.emit(
        'compass:updated',
        {
          delta,
          new_angle: newAngle,
          new_magnitude: newMagnitude,
        },
        'compass-store',
      );

      return { compass: newCompass };
    });
  },

  getActivePillars: () => {
    const { pillars } = get();
    return Object.entries(pillars).filter(
      ([_, value]) =>
        typeof value === 'object' &&
        value !== null &&
        'current' in value,
    ) as [string, PillarValue][];
  },

  reset: () => {
    set({
      compass: { ...DEFAULT_COMPASS, last_calibration: createTimestamp(), history: [] },
      pillars: createDefaultPillars(),
    });
  },
}));
