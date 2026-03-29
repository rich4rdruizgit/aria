import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SedimentService } from '@/features/sediment/services/sediment-service';
import { useSedimentStore } from '@/features/sediment/stores/sediment-store';
import { eventBus } from '@/shared/events/event-bus';
import { createId, createTimestamp } from '@/types/common';
import type { SignalId, DecisionId } from '@/types/common';
import type { DecisionOutcome } from '@/features/consciousness/types/decision.types';

describe('SedimentService', () => {
  let service: SedimentService;

  beforeEach(() => {
    useSedimentStore.getState().clear();
    eventBus.clear();
    service = new SedimentService();
    service.start();
  });

  afterEach(() => {
    service.stop();
  });

  it('deposits mark on signal:acknowledged', () => {
    eventBus.emit(
      'signal:acknowledged',
      {
        signal_id: createId<'SignalId'>('sig-1'),
        action: 'integrated',
      },
      'test',
    );

    const marks = useSedimentStore.getState().sediment.marks;
    expect(marks).toHaveLength(1);
    expect(marks[0].origin).toBe('signal_integrated');
  });

  it('deposits mark with signal_dismissed origin on dismissed signal', () => {
    eventBus.emit(
      'signal:acknowledged',
      {
        signal_id: createId<'SignalId'>('sig-2'),
        action: 'dismissed',
      },
      'test',
    );

    const marks = useSedimentStore.getState().sediment.marks;
    expect(marks).toHaveLength(1);
    expect(marks[0].origin).toBe('signal_dismissed');
  });

  it('deposits mark on signal:ignored', () => {
    eventBus.emit(
      'signal:ignored',
      {
        signal_id: createId<'SignalId'>('sig-3'),
        valence: 'withdraw',
      },
      'test',
    );

    const marks = useSedimentStore.getState().sediment.marks;
    expect(marks).toHaveLength(1);
    expect(marks[0].origin).toBe('signal_ignored');
    expect(marks[0].emotional_valence).toBeLessThan(0);
  });

  it('deposits mark on decision:made', () => {
    const outcome: DecisionOutcome = {
      decisionId: createId<'DecisionId'>('dec-1'),
      chosenOptionId: 'opt-a',
      closedPaths: [],
      regret_potential: 0.2,
      marks_generated: [],
      compass_influence: { angle: 0, magnitude: 0 },
      timestamp: createTimestamp(),
    };

    eventBus.emit('decision:made', { outcome }, 'test');

    const marks = useSedimentStore.getState().sediment.marks;
    expect(marks).toHaveLength(1);
    expect(marks[0].origin).toBe('decision_made');
  });

  it('runCycle deepens marks and processes grooves', () => {
    // Deposit marks first
    for (let i = 0; i < 5; i++) {
      useSedimentStore.getState().depositMark({
        theme: 'cycled',
        emotional_valence: 0.5,
        timestamp: createTimestamp(),
        origin: 'signal_integrated',
      });
    }

    service.runCycle();

    // Marks should be deeper
    const marks = useSedimentStore.getState().sediment.marks;
    expect(marks[0].depth).toBe(1);

    // Groove should have formed
    const grooves = useSedimentStore.getState().sediment.grooves;
    expect(grooves).toHaveLength(1);
  });

  it('runCycle promotes groove to disposition after 10+ cycles', () => {
    // Create strong groove
    for (let i = 0; i < 15; i++) {
      useSedimentStore.getState().depositMark({
        theme: 'promoted',
        emotional_valence: 0.6,
        timestamp: createTimestamp(),
        origin: 'signal_integrated',
      });
    }

    // Run 10 cycles to reach disposition threshold
    for (let i = 0; i < 10; i++) {
      service.runCycle();
    }

    const dispositions = useSedimentStore.getState().sediment.dispositions;
    expect(dispositions.length).toBeGreaterThanOrEqual(1);
  });

  it('runCycle crystallizes habit after 20+ cycles with strong disposition', () => {
    // Create very strong groove → disposition → habit chain
    for (let i = 0; i < 20; i++) {
      useSedimentStore.getState().depositMark({
        theme: 'habituated',
        emotional_valence: 0.7,
        timestamp: createTimestamp(),
        origin: 'signal_integrated',
      });
    }

    // Run 20 cycles
    for (let i = 0; i < 20; i++) {
      service.runCycle();
    }

    const habits = useSedimentStore.getState().sediment.habits;
    expect(habits.length).toBeGreaterThanOrEqual(1);
  });

  it('stop removes all event listeners', () => {
    service.stop();

    eventBus.emit(
      'signal:acknowledged',
      {
        signal_id: createId<'SignalId'>('sig-after-stop'),
        action: 'integrated',
      },
      'test',
    );

    expect(useSedimentStore.getState().sediment.marks).toHaveLength(0);
  });
});
