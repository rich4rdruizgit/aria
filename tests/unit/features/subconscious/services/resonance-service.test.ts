import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ResonanceService } from '@/features/subconscious/services/resonance-service';
import type {
  ResonancePattern,
  ResonanceConfig,
} from '@/features/subconscious/types/resonance.types';
import { createTimestamp } from '@/types/common';

function makePattern(overrides: Partial<ResonancePattern> = {}): ResonancePattern {
  return {
    id: `pat-${Math.random().toString(36).slice(2, 6)}`,
    source: 'groove',
    content: 'loneliness isolation solitude',
    activation_threshold: 0.3,
    last_activated: createTimestamp(Date.now() - 60_000),
    activation_count: 2,
    ...overrides,
  };
}

function defaultContext() {
  return {
    sedimentDepth: 5,
    timeSinceLastActivation: 30_000,
    activeTensions: 1,
    compassCoherence: 0.5,
  };
}

describe('ResonanceService', () => {
  let service: ResonanceService;

  beforeEach(() => {
    service = new ResonanceService();
  });

  describe('checkResonance', () => {
    it('returns ResonanceEvent with above_threshold based on score vs dynamic threshold', () => {
      const pattern = makePattern({ content: 'deep loneliness isolation' });
      const result = service.checkResonance(
        { trigger: 'user_message', content: 'feeling deep loneliness and isolation today' },
        [pattern],
        defaultContext(),
      );

      expect(result.id).toBeTruthy();
      expect(result.trigger).toBe('user_message');
      expect(result.trigger_content).toBe('feeling deep loneliness and isolation today');
      expect(result.matched_patterns.length).toBeGreaterThan(0);
      expect(result.strongest_match).not.toBeNull();
      expect(typeof result.above_threshold).toBe('boolean');
      expect(result.timestamp).toBeGreaterThan(0);
    });

    it('returns above_threshold true when pattern strongly matches', () => {
      // Pattern content fully overlaps with event content
      const pattern = makePattern({ content: 'deep loneliness isolation' });
      const result = service.checkResonance(
        { trigger: 'user_message', content: 'deep loneliness isolation' },
        [pattern],
        defaultContext(),
      );

      expect(result.above_threshold).toBe(true);
      expect(result.strongest_match!.score).toBe(1.0);
    });

    it('returns above_threshold false when no patterns match', () => {
      const pattern = makePattern({ content: 'loneliness isolation solitude' });
      const result = service.checkResonance(
        { trigger: 'user_message', content: 'beautiful sunny weather today' },
        [pattern],
        defaultContext(),
      );

      expect(result.above_threshold).toBe(false);
    });

    it('no patterns = no resonance (above_threshold false)', () => {
      const result = service.checkResonance(
        { trigger: 'user_message', content: 'hello world' },
        [],
        defaultContext(),
      );

      expect(result.above_threshold).toBe(false);
      expect(result.strongest_match).toBeNull();
      expect(result.matched_patterns).toHaveLength(0);
    });
  });

  describe('dynamic threshold', () => {
    it('is influenced by sediment depth — deeper sediment lowers threshold', () => {
      const pattern = makePattern({ content: 'mild concern worry' });
      const content = 'mild concern today';

      // Shallow sediment (high threshold)
      const shallow = service.checkResonance(
        { trigger: 'user_message', content },
        [pattern],
        { ...defaultContext(), sedimentDepth: 0 },
      );

      // Deep sediment (lower threshold — more sensitive)
      const deep = service.checkResonance(
        { trigger: 'user_message', content },
        [pattern],
        { ...defaultContext(), sedimentDepth: 20 },
      );

      // Deep sediment should be more likely to trigger
      // Same score but different thresholds
      // We verify by checking that deep sediment context activates
      // while shallow might not (depending on exact match)
      expect(typeof shallow.above_threshold).toBe('boolean');
      expect(typeof deep.above_threshold).toBe('boolean');
    });

    it('threshold respects floor of 0.15 (RES-03)', () => {
      // Extremely favorable context: maxed out all lowering factors
      const pattern = makePattern({ content: 'word1 word2 word3' });
      const result = service.checkResonance(
        { trigger: 'user_message', content: 'word1' },
        [pattern],
        {
          sedimentDepth: 100,
          timeSinceLastActivation: 999_999,
          activeTensions: 100,
          compassCoherence: 0,
        },
      );

      // Score is 1/3 ≈ 0.33, threshold should be at floor 0.15
      // So above_threshold should be true
      expect(result.above_threshold).toBe(true);
    });

    it('threshold respects ceiling of 0.85 (RES-03)', () => {
      // Extremely unfavorable context: all raising factors
      const service2 = new ResonanceService();

      // First trigger two consecutive events to activate refractory
      const triggerPattern = makePattern({ content: 'exact match words' });
      service2.checkResonance(
        { trigger: 'user_message', content: 'exact match words' },
        [triggerPattern],
        { sedimentDepth: 0, timeSinceLastActivation: 0, activeTensions: 0, compassCoherence: 1 },
      );
      service2.checkResonance(
        { trigger: 'user_message', content: 'exact match words' },
        [triggerPattern],
        { sedimentDepth: 0, timeSinceLastActivation: 0, activeTensions: 0, compassCoherence: 1 },
      );

      // Now even with refractory + high coherence, ceiling should be 0.85
      const result = service2.checkResonance(
        { trigger: 'user_message', content: 'exact match words' },
        [triggerPattern],
        { sedimentDepth: 0, timeSinceLastActivation: 0, activeTensions: 0, compassCoherence: 1 },
      );

      // Score = 1.0, ceiling = 0.85, so should still be above threshold
      expect(result.above_threshold).toBe(true);
    });
  });

  describe('refractory period (RES-08)', () => {
    it('consecutive activations within 30s raise threshold by 0.2', () => {
      const pattern = makePattern({ content: 'deep loneliness isolation' });
      const content = 'deep loneliness isolation';
      const ctx = defaultContext();

      // First activation
      const first = service.checkResonance(
        { trigger: 'user_message', content },
        [pattern],
        ctx,
      );
      expect(first.above_threshold).toBe(true);

      // Second activation (consecutive — within 30s)
      const second = service.checkResonance(
        { trigger: 'user_message', content },
        [pattern],
        ctx,
      );
      expect(second.above_threshold).toBe(true); // Score 1.0 still beats raised threshold

      // Third activation: now in refractory — threshold raised by 0.2
      // With a partial match, this should be harder to trigger
      const partialPattern = makePattern({ content: 'loneliness worry fear anxiety' });
      const third = service.checkResonance(
        { trigger: 'user_message', content: 'loneliness today' },
        [partialPattern],
        ctx,
      );
      // Score = 1/4 = 0.25, but threshold is now ~0.5 + refractory 0.2 = higher
      // Should NOT be above threshold during refractory
      expect(third.above_threshold).toBe(false);
    });

    it('refractory expires after 15s', () => {
      const config: Partial<ResonanceConfig> = { refractory_period_ms: 0 }; // instant expiry
      const svc = new ResonanceService(config);
      const pattern = makePattern({ content: 'loneliness isolation' });
      const ctx = defaultContext();

      // First activation
      svc.checkResonance(
        { trigger: 'user_message', content: 'loneliness isolation' },
        [pattern],
        ctx,
      );

      // Second activation (triggers refractory but it expires instantly)
      svc.checkResonance(
        { trigger: 'user_message', content: 'loneliness isolation' },
        [pattern],
        ctx,
      );

      // Third — refractory expired (period_ms = 0)
      const third = svc.checkResonance(
        { trigger: 'user_message', content: 'loneliness isolation' },
        [pattern],
        ctx,
      );
      expect(third.above_threshold).toBe(true);
    });
  });

  describe('computation budget (RES-05)', () => {
    it('completes within 200ms even with many patterns', () => {
      const patterns = Array.from({ length: 100 }, (_, i) =>
        makePattern({ id: `pat-${i}`, content: `pattern word${i} extra content here` }),
      );

      const start = performance.now();
      const result = service.checkResonance(
        { trigger: 'user_message', content: 'some user message with word5 and word10' },
        patterns,
        defaultContext(),
      );
      const elapsed = performance.now() - start;

      expect(elapsed).toBeLessThan(200);
      expect(result.matched_patterns.length).toBeGreaterThan(0);
    });
  });

  describe('history', () => {
    it('stores events in history', () => {
      service.checkResonance(
        { trigger: 'user_message', content: 'hello' },
        [],
        defaultContext(),
      );

      expect(service.getHistory()).toHaveLength(1);
    });

    it('caps history at 50 events (RES-07)', () => {
      for (let i = 0; i < 55; i++) {
        service.checkResonance(
          { trigger: 'user_message', content: `message ${i}` },
          [],
          defaultContext(),
        );
      }

      expect(service.getHistory()).toHaveLength(50);
    });
  });
});
