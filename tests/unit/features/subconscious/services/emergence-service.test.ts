import { describe, it, expect, beforeEach } from 'vitest';
import { EmergenceService } from '@/features/subconscious/services/emergence-service';
import { createId, createTimestamp } from '@/types/common';
import type { SedimentLayer, Mark, Groove, Disposition, Habit } from '@/features/sediment/types/sediment.types';

function makeLayer(overrides: Partial<SedimentLayer> = {}): SedimentLayer {
  return {
    marks: [],
    grooves: [],
    dispositions: [],
    habits: [],
    depth: 0,
    last_updated: createTimestamp(),
    ...overrides,
  };
}

function makeMark(overrides: Partial<Mark> = {}): Mark {
  return {
    id: createId<'MarkId'>(`mark-${Math.random().toString(36).slice(2, 8)}`),
    theme: 'test',
    emotional_valence: 0.5,
    timestamp: createTimestamp(),
    depth: 0,
    origin: 'signal_integrated',
    ...overrides,
  };
}

function makeGroove(overrides: Partial<Groove> = {}): Groove {
  return {
    id: createId<'GrooveId'>(`groove-${Math.random().toString(36).slice(2, 8)}`),
    theme: 'test-groove',
    mark_count: 5,
    average_valence: 0.5,
    strength: 0.5,
    first_formed: createTimestamp(),
    last_deepened: createTimestamp(),
    ...overrides,
  };
}

function makeDisposition(overrides: Partial<Disposition> = {}): Disposition {
  return {
    id: createId<'DispositionId'>(`disp-${Math.random().toString(36).slice(2, 8)}`),
    groove_id: createId<'GrooveId'>('groove-1'),
    tendency: 'approach',
    strength: 0.7,
    context_sensitivity: ['test'],
    ...overrides,
  };
}

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: createId<'HabitId'>(`habit-${Math.random().toString(36).slice(2, 8)}`),
    disposition_id: createId<'DispositionId'>('disp-1'),
    behavior: 'auto-approach on test',
    automaticity: 0.9,
    conscious_override_count: 0,
    last_triggered: createTimestamp(),
    ...overrides,
  };
}

describe('EmergenceService', () => {
  let service: EmergenceService;

  beforeEach(() => {
    service = new EmergenceService();
  });

  it('deep sediment (depth > 5) produces unconscious influences', () => {
    const deepMarks = Array.from({ length: 10 }, (_, i) =>
      makeMark({ depth: 8, theme: `deep-theme` }),
    );

    const layer = makeLayer({ marks: deepMarks });
    const state = service.checkEmergence(layer);

    expect(state.deep_pattern_count).toBe(10);
    expect(state.emergence_level).toBeGreaterThan(0);
  });

  it('shallow marks (depth <= 5) do NOT produce deep_pattern_count', () => {
    const shallowMarks = Array.from({ length: 10 }, () =>
      makeMark({ depth: 3 }),
    );

    const layer = makeLayer({ marks: shallowMarks });
    const state = service.checkEmergence(layer);

    expect(state.deep_pattern_count).toBe(0);
    expect(state.emergence_level).toBe(0);
  });

  it('habits always generate influences with conscious_visibility false', () => {
    const habit = makeHabit();
    const layer = makeLayer({ habits: [habit] });

    const influences = service.getActiveInfluences(layer);

    expect(influences).toHaveLength(1);
    expect(influences[0].source).toBe('habit');
    expect(influences[0].conscious_visibility).toBe(false);
    expect(influences[0].strength).toBe(habit.automaticity);
  });

  it('grooves bias interpretation when strength > 0.7', () => {
    const strongGroove = makeGroove({ strength: 0.8, theme: 'biased-toward' });
    const weakGroove = makeGroove({ strength: 0.5, theme: 'too-weak' });

    const layer = makeLayer({ grooves: [strongGroove, weakGroove] });
    const influences = service.getActiveInfluences(layer);

    // Only strong groove generates influence
    const grooveInfluences = influences.filter((i) => i.source === 'groove');
    expect(grooveInfluences).toHaveLength(1);
    expect(grooveInfluences[0].sourceId).toBe(strongGroove.id);
    expect(grooveInfluences[0].direction).toContain('biased-toward');
  });

  it('dispositions generate influences when strength > 0.5', () => {
    const strongDisp = makeDisposition({ strength: 0.7 });
    const weakDisp = makeDisposition({
      strength: 0.4,
      id: createId<'DispositionId'>('disp-weak'),
    });

    const layer = makeLayer({ dispositions: [strongDisp, weakDisp] });
    const influences = service.getActiveInfluences(layer);

    const dispInfluences = influences.filter((i) => i.source === 'disposition');
    expect(dispInfluences).toHaveLength(1);
    expect(dispInfluences[0].sourceId).toBe(strongDisp.id);
  });

  it('emergence level proportional to deep_pattern_count', () => {
    // 0 deep marks → 0 emergence
    const emptyLayer = makeLayer();
    expect(service.calculateEmergenceLevel(emptyLayer)).toBe(0);

    // 25 deep marks → 0.5 emergence
    const halfMarks = Array.from({ length: 25 }, () =>
      makeMark({ depth: 10 }),
    );
    const halfLayer = makeLayer({ marks: halfMarks });
    expect(service.calculateEmergenceLevel(halfLayer)).toBeCloseTo(0.5);

    // 50+ deep marks → 1.0 emergence (capped)
    const fullMarks = Array.from({ length: 60 }, () =>
      makeMark({ depth: 10 }),
    );
    const fullLayer = makeLayer({ marks: fullMarks });
    expect(service.calculateEmergenceLevel(fullLayer)).toBe(1);
  });

  it('checkEmergence returns complete EmergenceState', () => {
    const habit = makeHabit();
    const deepMarks = Array.from({ length: 10 }, () =>
      makeMark({ depth: 8 }),
    );

    const layer = makeLayer({ marks: deepMarks, habits: [habit] });
    const state = service.checkEmergence(layer);

    expect(state).toHaveProperty('active_influences');
    expect(state).toHaveProperty('emergence_level');
    expect(state).toHaveProperty('deep_pattern_count');
    expect(state.active_influences.length).toBeGreaterThan(0);
    expect(state.deep_pattern_count).toBe(10);
    expect(state.emergence_level).toBeCloseTo(0.2);
  });

  it('mixed layers: habits + dispositions + grooves all contribute influences', () => {
    const habit = makeHabit();
    const disposition = makeDisposition({ strength: 0.7 });
    const groove = makeGroove({ strength: 0.8 });

    const layer = makeLayer({
      habits: [habit],
      dispositions: [disposition],
      grooves: [groove],
    });

    const influences = service.getActiveInfluences(layer);

    const sources = new Set(influences.map((i) => i.source));
    expect(sources.has('habit')).toBe(true);
    expect(sources.has('disposition')).toBe(true);
    expect(sources.has('groove')).toBe(true);
  });

  it('empty sediment produces no influences and zero emergence', () => {
    const layer = makeLayer();
    const state = service.checkEmergence(layer);

    expect(state.active_influences).toHaveLength(0);
    expect(state.emergence_level).toBe(0);
    expect(state.deep_pattern_count).toBe(0);
  });
});
