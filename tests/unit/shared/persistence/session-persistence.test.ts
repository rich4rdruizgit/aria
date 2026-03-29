import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { SessionPersistence } from '@/shared/persistence/session-persistence';
import type { PersistableState } from '@/shared/persistence/session-persistence';
import { resetDB } from '@/shared/persistence/idb';
import { createTimestamp } from '@/types/common';
import type { CompassState, PillarState } from '@/features/consciousness/types/compass.types';
import type { SedimentLayer } from '@/features/sediment/types/sediment.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';

function makeCompassState(): CompassState {
  return {
    direction: 'curiosity',
    magnitude: 0.6,
    symbol: '->',
    pull: 'toward understanding',
    angle: 45,
    inertia: 0.3,
    coherence: 0.7,
    drift_rate: 2,
    last_calibration: createTimestamp(),
    history: [],
  };
}

function makePillarState(): PillarState {
  return {
    self: { current: 0.6, baseline: 0.5, momentum: 0.1, last_judgment_impact: 0.05 },
    temporal: { current: 0.5, baseline: 0.5, momentum: 0, last_judgment_impact: 0 },
    consequences: { current: 0.4, baseline: 0.5, momentum: -0.1, last_judgment_impact: -0.05 },
    agency: { current: 0.7, baseline: 0.5, momentum: 0.2, last_judgment_impact: 0.1 },
  };
}

function makeSedimentLayer(): SedimentLayer {
  return {
    marks: [],
    grooves: [],
    dispositions: [],
    habits: [],
    depth: 5,
    last_updated: createTimestamp(),
  };
}

function makeEnvironmentState(): EnvironmentState {
  return {
    presence: 'active',
    weather: 'warm',
    terrain: 'open',
    light: 'bright',
    last_event_timestamp: createTimestamp(),
    session_duration: 60_000,
    habitability_index: 0.8,
  };
}

function makeState(): PersistableState {
  return {
    compass: makeCompassState(),
    pillars: makePillarState(),
    sediment: makeSedimentLayer(),
    environment: makeEnvironmentState(),
    signals: [],
  };
}

describe('SessionPersistence', () => {
  let persistence: SessionPersistence;

  beforeEach(async () => {
    resetDB();
    persistence = new SessionPersistence();
    // Clear any leftover state from previous tests
    await persistence.clearState();
  });

  it('save and restore round-trip preserves all state', async () => {
    const state = makeState();
    await persistence.saveState(state);

    const restored = await persistence.restoreState();

    expect(restored).not.toBeNull();
    expect(restored!.compass.direction).toBe(state.compass.direction);
    expect(restored!.compass.magnitude).toBe(state.compass.magnitude);
    expect(restored!.compass.angle).toBe(state.compass.angle);
    expect(restored!.pillars.self.current).toBe(state.pillars.self.current);
    expect(restored!.pillars.agency.current).toBe(state.pillars.agency.current);
    expect(restored!.sediment.depth).toBe(state.sediment.depth);
    expect(restored!.environment.presence).toBe(state.environment.presence);
    expect(restored!.environment.weather).toBe(state.environment.weather);
    expect(restored!.signals).toEqual(state.signals);
    expect(restored!.persisted_at).toBeGreaterThan(0);
  });

  it('restore returns null when nothing saved', async () => {
    const restored = await persistence.restoreState();
    expect(restored).toBeNull();
  });

  it('clear removes all state', async () => {
    const state = makeState();
    await persistence.saveState(state);

    // Verify it was saved
    const before = await persistence.restoreState();
    expect(before).not.toBeNull();

    // Clear
    await persistence.clearState();

    // Verify cleared
    const after = await persistence.restoreState();
    expect(after).toBeNull();
  });

  it('overwrites previous state on second save', async () => {
    const state1 = makeState();
    state1.compass.direction = 'first';
    await persistence.saveState(state1);

    const state2 = makeState();
    state2.compass.direction = 'second';
    await persistence.saveState(state2);

    const restored = await persistence.restoreState();
    expect(restored!.compass.direction).toBe('second');
  });
});
