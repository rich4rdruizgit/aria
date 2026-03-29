import { describe, it, expect, beforeEach } from 'vitest';
import { useCompassStore, DEFAULT_COMPASS, DEFAULT_PILLAR_VALUE } from '@/features/consciousness/stores/compass-store';
import type { CompassDelta } from '@/features/consciousness/types/compass.types';

describe('CompassStore', () => {
  beforeEach(() => {
    useCompassStore.getState().reset();
  });

  it('initializes with default compass state', () => {
    const state = useCompassStore.getState();
    expect(state.compass.direction).toBe('unoriented');
    expect(state.compass.magnitude).toBe(0.5);
    expect(state.compass.angle).toBe(0);
    expect(state.compass.inertia).toBe(0.3);
    expect(state.compass.coherence).toBe(0.5);
  });

  it('initializes with default pillar values', () => {
    const state = useCompassStore.getState();
    expect(state.pillars.self.current).toBe(0.05);
    expect(state.pillars.self.baseline).toBe(0.05);
    expect(state.pillars.temporal.current).toBe(0.05);
    expect(state.pillars.consequences.current).toBe(0.05);
    expect(state.pillars.agency.current).toBe(0.05);
  });

  it('updateDirection applies inertia (max change = 15 * (1 - inertia) degrees per CMP-02)', () => {
    // Default inertia = 0.3, so max change = 15 * (1 - 0.3) = 10.5 degrees
    useCompassStore.getState().updateDirection(0.8, 90);

    const state = useCompassStore.getState();
    // Angle should move toward 90 but limited by inertia
    expect(state.compass.angle).toBeLessThanOrEqual(10.5);
    expect(state.compass.angle).toBeGreaterThan(0);
  });

  it('updateDirection respects large pull values with inertia cap', () => {
    // Try to shift 180 degrees, inertia 0.3 → max 10.5 per step
    useCompassStore.getState().updateDirection(1.0, 180);

    const state = useCompassStore.getState();
    expect(state.compass.angle).toBeLessThanOrEqual(10.5);
  });

  it('pillar violation costs 2.5x alignment reward (CMP-09: +0.02 align, -0.05 violate)', () => {
    const before = useCompassStore.getState().pillars.self.current;

    useCompassStore.getState().alignPillar('self');
    const afterAlign = useCompassStore.getState().pillars.self.current;
    expect(afterAlign).toBeCloseTo(before + 0.02, 5);

    useCompassStore.getState().violatePillar('self');
    const afterViolate = useCompassStore.getState().pillars.self.current;
    expect(afterViolate).toBeCloseTo(afterAlign - 0.05, 5);
  });

  it('max 7 active pillars (CMP-06) — 4 seed + 3 emergent', () => {
    // Add 3 emergent pillars — should succeed
    useCompassStore.getState().updatePillar('creativity', 0.1);
    useCompassStore.getState().updatePillar('empathy', 0.1);
    useCompassStore.getState().updatePillar('resilience', 0.1);

    const pillars = useCompassStore.getState().getActivePillars();
    expect(pillars.length).toBe(7);

    // Adding an 8th should not create a new pillar
    useCompassStore.getState().updatePillar('wisdom', 0.1);
    const pillarsAfter = useCompassStore.getState().getActivePillars();
    expect(pillarsAfter.length).toBe(7);
  });

  it('session resume adds +0.1 inertia (CMP-10)', () => {
    const before = useCompassStore.getState().compass.inertia;
    useCompassStore.getState().resumeSession();
    const after = useCompassStore.getState().compass.inertia;
    expect(after).toBeCloseTo(before + 0.1, 5);
  });

  it('stable compass increases inertia (CMP-03)', () => {
    // When direction is consistent, inertia should increase
    const before = useCompassStore.getState().compass.inertia;

    // Multiple small updates in the same direction → stability
    useCompassStore.getState().updateDirection(0.5, 5);
    useCompassStore.getState().updateDirection(0.5, 5);
    useCompassStore.getState().updateDirection(0.5, 5);

    const after = useCompassStore.getState().compass.inertia;
    expect(after).toBeGreaterThanOrEqual(before);
  });

  it('applyDelta updates compass from delta', () => {
    const delta: CompassDelta = {
      angle_shift: 10,
      magnitude_delta: 0.1,
      wobble_delta: 0,
      new_direction: 'curiosity',
      new_symbol: '🔍',
      new_pull: 'toward the unknown',
      source: 'judgment',
    };

    useCompassStore.getState().applyDelta(delta);

    const state = useCompassStore.getState();
    expect(state.compass.direction).toBe('curiosity');
    expect(state.compass.symbol).toBe('🔍');
    expect(state.compass.pull).toBe('toward the unknown');
    expect(state.compass.angle).toBe(10);
    expect(state.compass.magnitude).toBeCloseTo(0.6, 5);
  });

  it('getActivePillars returns key-value pairs', () => {
    const pillars = useCompassStore.getState().getActivePillars();
    expect(pillars.length).toBe(4);
    expect(pillars.map(([key]) => key).sort()).toEqual(['agency', 'consequences', 'self', 'temporal']);
  });
});
