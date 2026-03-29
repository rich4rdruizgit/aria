import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useSedimentStore } from '@/features/sediment/stores/sediment-store';
import { eventBus } from '@/shared/events/event-bus';
import { createId, createTimestamp } from '@/types/common';
import type { Mark, MarkOrigin } from '@/features/sediment/types/sediment.types';
import type { GrooveId, DispositionId } from '@/types/common';

function makeMark(
  overrides: Partial<Omit<Mark, 'id' | 'depth'>> = {},
): Omit<Mark, 'id' | 'depth'> {
  return {
    theme: 'test-theme',
    emotional_valence: 0.5,
    timestamp: createTimestamp(),
    origin: 'signal_integrated' as MarkOrigin,
    ...overrides,
  };
}

describe('SedimentStore', () => {
  beforeEach(() => {
    useSedimentStore.getState().clear();
    eventBus.clear();
  });

  // SED-01: depositMark adds mark with depth 0
  it('SED-01: depositMark adds mark with depth 0', () => {
    const store = useSedimentStore.getState();
    store.depositMark(makeMark());

    const state = useSedimentStore.getState();
    expect(state.sediment.marks).toHaveLength(1);
    expect(state.sediment.marks[0].depth).toBe(0);
    expect(state.sediment.marks[0].theme).toBe('test-theme');
  });

  // Append-only: marks accumulate, never deleted
  it('marks accumulate (append-only, never deleted)', () => {
    const store = useSedimentStore.getState();

    store.depositMark(makeMark({ theme: 'a' }));
    store.depositMark(makeMark({ theme: 'b' }));
    store.depositMark(makeMark({ theme: 'c' }));

    expect(useSedimentStore.getState().sediment.marks).toHaveLength(3);

    // Add more — previous ones still there
    useSedimentStore.getState().depositMark(makeMark({ theme: 'd' }));
    const marks = useSedimentStore.getState().sediment.marks;
    expect(marks).toHaveLength(4);
    expect(marks.map((m) => m.theme)).toEqual(['a', 'b', 'c', 'd']);
  });

  // SED-02: 5+ marks with same theme auto-form groove
  it('SED-02: 5+ marks with same theme auto-form groove', () => {
    const store = useSedimentStore.getState();

    for (let i = 0; i < 5; i++) {
      store.depositMark(makeMark({ theme: 'recurring', emotional_valence: 0.5 }));
    }

    useSedimentStore.getState().processGrooves();

    const grooves = useSedimentStore.getState().sediment.grooves;
    expect(grooves).toHaveLength(1);
    expect(grooves[0].theme).toBe('recurring');
    expect(grooves[0].mark_count).toBe(5);
  });

  // Groove strength proportional to mark count and valence consistency
  it('groove strength proportional to mark count and valence consistency', () => {
    const store = useSedimentStore.getState();

    // Consistent valences → higher strength
    for (let i = 0; i < 10; i++) {
      store.depositMark(makeMark({ theme: 'consistent', emotional_valence: 0.5 }));
    }
    useSedimentStore.getState().processGrooves();

    const consistentGroove = useSedimentStore.getState().sediment.grooves.find(
      (g) => g.theme === 'consistent',
    );
    expect(consistentGroove).toBeDefined();
    expect(consistentGroove!.strength).toBeGreaterThan(0);

    // Now add inconsistent marks for a different theme
    useSedimentStore.getState().clear();
    for (let i = 0; i < 10; i++) {
      useSedimentStore.getState().depositMark(
        makeMark({
          theme: 'inconsistent',
          emotional_valence: i % 2 === 0 ? 0.9 : -0.9,
        }),
      );
    }
    useSedimentStore.getState().processGrooves();

    const inconsistentGroove = useSedimentStore
      .getState()
      .sediment.grooves.find((g) => g.theme === 'inconsistent');
    expect(inconsistentGroove).toBeDefined();

    // Consistent valences should produce stronger groove
    expect(consistentGroove!.strength).toBeGreaterThan(
      inconsistentGroove!.strength,
    );
  });

  // SED-03: Groove with strength > 0.6 for 10+ cycles → disposition
  it('SED-03: groove with strength > 0.6 for 10+ cycles forms disposition', () => {
    const store = useSedimentStore.getState();

    // Create many marks to get groove strength > 0.6
    for (let i = 0; i < 15; i++) {
      store.depositMark(makeMark({ theme: 'strong-pattern', emotional_valence: 0.6 }));
    }
    store.processGrooves();

    const groove = useSedimentStore.getState().sediment.grooves[0];
    expect(groove.strength).toBeGreaterThan(0.6);

    // Form disposition
    useSedimentStore.getState().formDisposition(groove.id);

    const dispositions = useSedimentStore.getState().sediment.dispositions;
    expect(dispositions).toHaveLength(1);
    expect(dispositions[0].groove_id).toBe(groove.id);
  });

  // SED-04: Disposition with strength > 0.8 for 20+ cycles → habit
  it('SED-04: disposition with strength > 0.8 crystallizes into habit', () => {
    const store = useSedimentStore.getState();

    // Create very strong groove
    for (let i = 0; i < 20; i++) {
      store.depositMark(makeMark({ theme: 'habitual', emotional_valence: 0.7 }));
    }
    store.processGrooves();

    const groove = useSedimentStore.getState().sediment.grooves[0];
    useSedimentStore.getState().formDisposition(groove.id);

    const disposition = useSedimentStore.getState().sediment.dispositions[0];
    expect(disposition.strength).toBeGreaterThan(0.8);

    useSedimentStore.getState().crystallizeHabit(disposition.id);

    const habits = useSedimentStore.getState().sediment.habits;
    expect(habits).toHaveLength(1);
    expect(habits[0].disposition_id).toBe(disposition.id);
  });

  // SED-05: Marks deepen over time (depth increments)
  it('SED-05: marks deepen over time', () => {
    const store = useSedimentStore.getState();
    store.depositMark(makeMark({ origin: 'signal_integrated' }));

    expect(useSedimentStore.getState().sediment.marks[0].depth).toBe(0);

    useSedimentStore.getState().deepenMarks();
    expect(useSedimentStore.getState().sediment.marks[0].depth).toBe(1);

    useSedimentStore.getState().deepenMarks();
    expect(useSedimentStore.getState().sediment.marks[0].depth).toBe(2);
  });

  // SED-06: Marks at depth > 5 hidden from getVisibleLayers
  it('SED-06: marks at depth > 5 hidden from getVisibleLayers', () => {
    const store = useSedimentStore.getState();
    store.depositMark(makeMark({ origin: 'signal_integrated' }));

    // Deepen 5 times → depth = 5 (still visible)
    for (let i = 0; i < 5; i++) {
      useSedimentStore.getState().deepenMarks();
    }

    let visible = useSedimentStore.getState().getVisibleLayers();
    expect(visible.marks).toHaveLength(1);

    // Deepen once more → depth = 6 (hidden)
    useSedimentStore.getState().deepenMarks();

    visible = useSedimentStore.getState().getVisibleLayers();
    expect(visible.marks).toHaveLength(0);

    // But full depth still has it
    const full = useSedimentStore.getState().getFullDepth();
    expect(full.marks).toHaveLength(1);
    expect(full.marks[0].depth).toBe(6);
  });

  // SED-07: Dismissed/ignored signals sink 2x faster
  it('SED-07: dismissed/ignored signals sink 2x faster', () => {
    const store = useSedimentStore.getState();

    store.depositMark(makeMark({ origin: 'signal_integrated', theme: 'normal' }));
    store.depositMark(makeMark({ origin: 'signal_dismissed', theme: 'dismissed' }));
    store.depositMark(makeMark({ origin: 'signal_ignored', theme: 'ignored' }));

    useSedimentStore.getState().deepenMarks();

    const marks = useSedimentStore.getState().sediment.marks;
    const normal = marks.find((m) => m.theme === 'normal')!;
    const dismissed = marks.find((m) => m.theme === 'dismissed')!;
    const ignored = marks.find((m) => m.theme === 'ignored')!;

    expect(normal.depth).toBe(1);       // +1 for normal
    expect(dismissed.depth).toBe(2);    // +2 for dismissed
    expect(ignored.depth).toBe(2);      // +2 for ignored
  });

  // SED-09: sediment_profile excludes deep marks but includes grooves
  it('SED-09: sediment profile excludes deep marks but includes grooves', () => {
    const store = useSedimentStore.getState();

    // Create marks and grooves
    for (let i = 0; i < 5; i++) {
      store.depositMark(makeMark({ theme: 'profiled' }));
    }
    store.processGrooves();

    const profile = useSedimentStore.getState().getSedimentProfile();

    // Profile has grooves
    expect(profile.grooves).toHaveLength(1);
    expect(profile.grooves[0].theme).toBe('profiled');

    // Profile does NOT have marks (by design — profile is grooves/dispositions/habits/depth)
    expect(profile).not.toHaveProperty('marks');
    expect(profile).toHaveProperty('depth');
  });

  it('emits sediment:mark_added on depositMark', () => {
    const handler = vi.fn();
    eventBus.on('sediment:mark_added', handler);

    useSedimentStore.getState().depositMark(makeMark());

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0].payload.mark).toMatchObject({
      theme: 'test-theme',
      depth: 0,
    });
  });

  it('emits sediment:groove_deepened when groove is formed', () => {
    const handler = vi.fn();
    eventBus.on('sediment:groove_deepened', handler);

    for (let i = 0; i < 5; i++) {
      useSedimentStore.getState().depositMark(makeMark({ theme: 'emitted' }));
    }
    useSedimentStore.getState().processGrooves();

    expect(handler).toHaveBeenCalledOnce();
  });

  it('emits sediment:habit_formed when habit crystallizes', () => {
    const handler = vi.fn();
    eventBus.on('sediment:habit_formed', handler);

    for (let i = 0; i < 20; i++) {
      useSedimentStore.getState().depositMark(makeMark({ theme: 'habitual', emotional_valence: 0.7 }));
    }
    useSedimentStore.getState().processGrooves();

    const groove = useSedimentStore.getState().sediment.grooves[0];
    useSedimentStore.getState().formDisposition(groove.id);

    const disposition = useSedimentStore.getState().sediment.dispositions[0];
    useSedimentStore.getState().crystallizeHabit(disposition.id);

    expect(handler).toHaveBeenCalledOnce();
  });

  it('4 marks with same theme do NOT form a groove', () => {
    for (let i = 0; i < 4; i++) {
      useSedimentStore.getState().depositMark(makeMark({ theme: 'not-enough' }));
    }
    useSedimentStore.getState().processGrooves();

    expect(useSedimentStore.getState().sediment.grooves).toHaveLength(0);
  });

  it('disposition not formed if groove strength < 0.6', () => {
    // 5 marks with wildly inconsistent valences → low strength
    for (let i = 0; i < 5; i++) {
      useSedimentStore.getState().depositMark(
        makeMark({
          theme: 'weak-groove',
          emotional_valence: i % 2 === 0 ? 1.0 : -1.0,
        }),
      );
    }
    useSedimentStore.getState().processGrooves();

    const groove = useSedimentStore.getState().sediment.grooves[0];
    expect(groove).toBeDefined();
    // With 5 marks and wildly inconsistent valences, strength should be low
    expect(groove.strength).toBeLessThan(0.6);

    useSedimentStore.getState().formDisposition(groove.id);
    expect(useSedimentStore.getState().sediment.dispositions).toHaveLength(0);
  });

  it('clear resets all state', () => {
    useSedimentStore.getState().depositMark(makeMark());
    useSedimentStore.getState().clear();

    const state = useSedimentStore.getState();
    expect(state.sediment.marks).toHaveLength(0);
    expect(state.sediment.grooves).toHaveLength(0);
    expect(state.sediment.dispositions).toHaveLength(0);
    expect(state.sediment.habits).toHaveLength(0);
  });
});
