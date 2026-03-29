import { describe, it, expect } from 'vitest';
import { AbsenceService } from '@/features/subconscious/services/absence-service';
import type { SedimentLayer, Mark, Groove } from '@/features/sediment/types/sediment.types';
import { createId, createTimestamp } from '@/types/common';

function makeMark(overrides: Partial<Mark> = {}): Mark {
  return {
    id: createId<'MarkId'>(`mark-${Math.random().toString(36).slice(2, 6)}`),
    theme: 'test-theme',
    emotional_valence: 0.3,
    timestamp: createTimestamp(),
    depth: 1,
    origin: 'signal_integrated',
    ...overrides,
  };
}

function makeGroove(overrides: Partial<Groove> = {}): Groove {
  return {
    id: createId<'GrooveId'>(`groove-${Math.random().toString(36).slice(2, 6)}`),
    theme: 'existing-groove',
    mark_count: 7,
    average_valence: 0.4,
    strength: 0.7,
    first_formed: createTimestamp(),
    last_deepened: createTimestamp(),
    ...overrides,
  };
}

function makeSediment(overrides: Partial<SedimentLayer> = {}): SedimentLayer {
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

describe('AbsenceService', () => {
  const service = new AbsenceService();

  describe('processDisconnect', () => {
    it('returns a compaction result', () => {
      const sediment = makeSediment({
        marks: [makeMark(), makeMark()],
      });

      const result = service.processDisconnect(sediment);

      expect(result.sediment_compacted).toBe(true);
      expect(typeof result.grooves_promoted).toBe('number');
      expect(typeof result.dispositions_formed).toBe('number');
    });

    it('detects groove promotions from accumulated marks', () => {
      // 6 marks with same theme and enough strength for promotion
      const marks = Array.from({ length: 6 }, (_, i) =>
        makeMark({ theme: 'recurring-theme', emotional_valence: 0.5, depth: i }),
      );

      const sediment = makeSediment({ marks });
      const result = service.processDisconnect(sediment);

      expect(result.grooves_promoted).toBe(1);
    });

    it('does not double-promote existing groove themes', () => {
      const marks = Array.from({ length: 7 }, () =>
        makeMark({ theme: 'already-grooved' }),
      );

      const sediment = makeSediment({
        marks,
        grooves: [makeGroove({ theme: 'already-grooved' })],
      });

      const result = service.processDisconnect(sediment);
      expect(result.grooves_promoted).toBe(0);
    });
  });

  describe('processReconnect', () => {
    it('adds inertia bump of 0.1', () => {
      const sediment = makeSediment({ marks: [makeMark()] });
      const result = service.processReconnect(3_600_000, sediment); // 1 hour

      expect(result.inertia_bump).toBe(0.1);
    });

    it('deepens marks based on absence duration (1 depth per hour)', () => {
      const mark = makeMark({ depth: 2 });
      const sediment = makeSediment({ marks: [mark] });

      // 3 hours absence => ceil(3) = 3 depth increase
      service.processReconnect(3 * 3_600_000, sediment);

      expect(mark.depth).toBe(5); // 2 + 3
    });

    it('deepens marks by 1 for sub-hour absence', () => {
      const mark = makeMark({ depth: 0 });
      const sediment = makeSediment({ marks: [mark] });

      // 30 minutes => ceil(0.5) = 1
      service.processReconnect(1_800_000, sediment);

      expect(mark.depth).toBe(1);
    });

    it('creates absence mark with theme "absence"', () => {
      const sediment = makeSediment();
      const result = service.processReconnect(3_600_000, sediment);

      expect(result.absence_mark).toBeDefined();
      expect(result.absence_mark.theme).toBe('absence');
      expect(result.absence_mark.origin).toBe('environment_event');
    });

    it('creates neutral valence for short absence (<= 1h)', () => {
      const sediment = makeSediment();
      const result = service.processReconnect(1_800_000, sediment); // 30 min

      expect(result.absence_mark.emotional_valence).toBe(0);
    });

    it('creates negative valence for long absence (>= 24h)', () => {
      const sediment = makeSediment();
      const result = service.processReconnect(24 * 3_600_000, sediment);

      expect(result.absence_mark.emotional_valence).toBeLessThan(0);
      expect(result.absence_mark.emotional_valence).toBeCloseTo(-0.6, 1);
    });

    it('creates interpolated valence for medium absence', () => {
      const sediment = makeSediment();
      // 12 hours — midpoint between 1h and 24h
      const result = service.processReconnect(12 * 3_600_000, sediment);

      expect(result.absence_mark.emotional_valence).toBeLessThan(0);
      expect(result.absence_mark.emotional_valence).toBeGreaterThan(-0.6);
    });

    it('long absence (>24h) deepens marks significantly', () => {
      const mark = makeMark({ depth: 0 });
      const sediment = makeSediment({ marks: [mark] });

      // 48 hours => ceil(48) = 48 depth increase
      service.processReconnect(48 * 3_600_000, sediment);

      expect(mark.depth).toBe(48);
    });

    it('returns groove promotions from deepened marks', () => {
      // 6 marks with same theme — after deepening they should promote
      const marks = Array.from({ length: 6 }, () =>
        makeMark({ theme: 'deepening-theme', emotional_valence: 0.5 }),
      );

      const sediment = makeSediment({ marks });
      const result = service.processReconnect(3_600_000, sediment);

      expect(result.groove_promotions).toContain('deepening-theme');
    });
  });
});
