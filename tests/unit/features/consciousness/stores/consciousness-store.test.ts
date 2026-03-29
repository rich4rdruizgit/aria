import { describe, it, expect, beforeEach } from 'vitest';
import { useConsciousnessStore } from '@/features/consciousness/stores/consciousness-store';
import { createId, createTimestamp } from '@/types/common';
import type { Interpretation } from '@/features/consciousness/types/interpretation.types';

function makeInterpretation(overrides: Partial<Interpretation> = {}): Interpretation {
  return {
    id: createId<'InterpretationId'>(`int-${Math.random().toString(36).slice(2, 8)}`),
    signalId: createId<'SignalId'>(`sig-${Math.random().toString(36).slice(2, 8)}`),
    conscious_reading: 'a sense of wonder',
    confidence: 0.7,
    action_taken: 'integrated',
    timestamp: createTimestamp(),
    ...overrides,
  };
}

describe('ConsciousnessStore', () => {
  beforeEach(() => {
    useConsciousnessStore.setState({
      interpretations: [],
      misinterpretationRate: 0.4,
    });
  });

  it('tracks interpretation history', () => {
    const interp = makeInterpretation();
    useConsciousnessStore.getState().addInterpretation(interp);

    expect(useConsciousnessStore.getState().interpretations).toHaveLength(1);
    expect(useConsciousnessStore.getState().interpretations[0]).toEqual(interp);
  });

  it('misinterpretation rate starts at 0.4', () => {
    expect(useConsciousnessStore.getState().misinterpretationRate).toBe(0.4);
  });

  it('misinterpretation rate decreases with sediment depth', () => {
    useConsciousnessStore.getState().updateMisinterpretationRate(5);
    // max(0.05, 0.4 - 5 * 0.02) = max(0.05, 0.3) = 0.3
    expect(useConsciousnessStore.getState().misinterpretationRate).toBeCloseTo(0.3, 10);
  });

  it('misinterpretation rate has floor of 0.05', () => {
    useConsciousnessStore.getState().updateMisinterpretationRate(100);
    // max(0.05, 0.4 - 100 * 0.02) = max(0.05, -1.6) = 0.05
    expect(useConsciousnessStore.getState().misinterpretationRate).toBe(0.05);
  });

  it('getRecentInterpretations returns last N interpretations', () => {
    const store = useConsciousnessStore.getState();
    for (let i = 0; i < 10; i++) {
      store.addInterpretation(
        makeInterpretation({
          id: createId<'InterpretationId'>(`int-${i}`),
          conscious_reading: `reading-${i}`,
        }),
      );
    }

    // Re-get state after mutations
    const recent = useConsciousnessStore.getState().getRecentInterpretations(3);
    expect(recent).toHaveLength(3);
    expect(recent[0].conscious_reading).toBe('reading-7');
    expect(recent[2].conscious_reading).toBe('reading-9');
  });
});
