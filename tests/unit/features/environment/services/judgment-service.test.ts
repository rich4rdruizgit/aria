import { describe, it, expect, beforeEach } from 'vitest';
import { JudgmentService } from '@/features/environment/services/judgment-service';
import type { CompassState } from '@/features/consciousness/types/compass.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';
import { createTimestamp } from '@/types/common';
import type { Timestamp } from '@/types/common';

// ── Test helpers ──────────────────────────────────────────────────

function makeCompassState(overrides: Partial<CompassState> = {}): CompassState {
  return {
    direction: 'test',
    magnitude: 0.5,
    symbol: '',
    pull: '',
    angle: 0,
    inertia: 0.3,
    coherence: 0.5,
    drift_rate: 0,
    last_calibration: createTimestamp(),
    history: [],
    ...overrides,
  };
}

function makeEnvironmentState(overrides: Partial<EnvironmentState> = {}): EnvironmentState {
  return {
    presence: 'active',
    weather: 'calm',
    terrain: 'unknown',
    light: 'dim',
    last_event_timestamp: createTimestamp(),
    session_duration: 0,
    habitability_index: 0.5,
    ...overrides,
  };
}

describe('JudgmentService', () => {
  let service: JudgmentService;

  beforeEach(() => {
    service = new JudgmentService();
  });

  // ── judgeSelf (JDG-02) ─────────────────────────────────────────

  describe('judgeSelf', () => {
    it('returns high coherence when deviation < 10 degrees', () => {
      const compass = makeCompassState({ angle: 45 });
      const result = service.judgeSelf(compass, 50, []);

      expect(result.coherence_score).toBeGreaterThan(0.9);
      expect(result.compass_deviation).toBe(5);
    });

    it('returns coherence of 1.0 when perfectly aligned', () => {
      const compass = makeCompassState({ angle: 90 });
      const result = service.judgeSelf(compass, 90, []);

      expect(result.coherence_score).toBe(1.0);
      expect(result.compass_deviation).toBe(0);
    });

    it('returns low coherence when deviation > 90 degrees', () => {
      const compass = makeCompassState({ angle: 0 });
      const result = service.judgeSelf(compass, 100, []);

      // deviation = 100, coherence = 1 - min(100/90, 1) = 0
      expect(result.coherence_score).toBe(0);
    });

    it('reduces coherence by 0.1 per violated pillar', () => {
      const compass = makeCompassState({ angle: 45 });
      const withoutViolation = service.judgeSelf(compass, 45, []);

      service.reset();
      const withOneViolation = service.judgeSelf(compass, 45, ['self']);
      expect(withOneViolation.coherence_score).toBeCloseTo(
        withoutViolation.coherence_score - 0.1,
        5,
      );

      service.reset();
      const withTwoViolations = service.judgeSelf(compass, 45, ['self', 'agency']);
      expect(withTwoViolations.coherence_score).toBeCloseTo(
        withoutViolation.coherence_score - 0.2,
        5,
      );
    });

    it('coherence never goes below 0 with many violations', () => {
      const compass = makeCompassState({ angle: 0 });
      const result = service.judgeSelf(compass, 80, [
        'self',
        'temporal',
        'consequences',
        'agency',
      ]);

      expect(result.coherence_score).toBeGreaterThanOrEqual(0);
    });

    it('returns violated_pillars in the result', () => {
      const compass = makeCompassState();
      const result = service.judgeSelf(compass, 0, ['self', 'agency']);
      expect(result.violated_pillars).toEqual(['self', 'agency']);
    });

    it('low coherence when deviation > 30 for 5+ cycles (CMP-04)', () => {
      const compass = makeCompassState({ angle: 0 });

      // 5 cycles with deviation > 30
      for (let i = 0; i < 4; i++) {
        service.judgeSelf(compass, 40, []);
      }

      // 5th cycle — should force coherence below 0.5
      const result = service.judgeSelf(compass, 40, []);
      expect(result.coherence_score).toBeLessThan(0.5);
    });

    it('resets low coherence counter when deviation drops below 30', () => {
      const compass = makeCompassState({ angle: 0 });

      // 3 cycles with high deviation
      for (let i = 0; i < 3; i++) {
        service.judgeSelf(compass, 40, []);
      }

      // 1 cycle with low deviation — resets counter
      service.judgeSelf(compass, 10, []);

      // 4 more cycles — but counter was reset, so total is 4, not 8
      for (let i = 0; i < 4; i++) {
        service.judgeSelf(compass, 40, []);
      }

      const result = service.judgeSelf(compass, 40, []);
      // Now 5 consecutive cycles again → should be < 0.5
      expect(result.coherence_score).toBeLessThan(0.5);
    });

    it('handles angle wrapping (compass=350, response=10 → deviation=20)', () => {
      const compass = makeCompassState({ angle: 350 });
      const result = service.judgeSelf(compass, 10, []);

      // abs(350 - 10) % 360 = 340, but > 180 → 360 - 340 = 20
      expect(result.compass_deviation).toBe(20);
      expect(result.coherence_score).toBeGreaterThan(0.7);
    });
  });

  // ── judgeEnvironment (JDG-03) ──────────────────────────────────

  describe('judgeEnvironment', () => {
    it('returns momentum/depth/tension from environment state', () => {
      const env = makeEnvironmentState({
        presence: 'active',
        weather: 'warm',
        terrain: 'open',
        light: 'bright',
      });

      const result = service.judgeEnvironment(env);

      expect(result.momentum).toBe('accelerating');
      expect(result.depth).toBe('deep');
      expect(result.tension).toBe('absent');
      expect(typeof result.narrative_reading).toBe('string');
    });

    it('returns stalled momentum when absent', () => {
      const env = makeEnvironmentState({ presence: 'absent' });
      const result = service.judgeEnvironment(env);
      expect(result.momentum).toBe('stalled');
    });

    it('returns decelerating momentum when fading', () => {
      const env = makeEnvironmentState({ presence: 'fading' });
      const result = service.judgeEnvironment(env);
      expect(result.momentum).toBe('decelerating');
    });

    it('returns escalated tension when stormy+hostile', () => {
      const env = makeEnvironmentState({
        weather: 'stormy',
        terrain: 'hostile',
      });
      const result = service.judgeEnvironment(env);
      expect(result.tension).toBe('escalated');
    });

    it('returns surfaced tension when only stormy', () => {
      const env = makeEnvironmentState({ weather: 'stormy', terrain: 'unknown' });
      const result = service.judgeEnvironment(env);
      expect(result.tension).toBe('surfaced');
    });

    it('returns latent tension when shifting weather', () => {
      const env = makeEnvironmentState({ weather: 'shifting' });
      const result = service.judgeEnvironment(env);
      expect(result.tension).toBe('latent');
    });
  });

  // ── judgeUser (JDG-04 & JDG-07) ───────────────────────────────

  describe('judgeUser', () => {
    it('returns full confidence when silence < 60s', () => {
      const lastMsg = createTimestamp();
      const now = createTimestamp(lastMsg + 30_000);

      const result = service.judgeUser(
        lastMsg,
        { lengths: [100], frequencies: [1] },
        null,
        now,
      );

      expect(result.confidence).toBe(1.0);
    });

    it('decays confidence between 60s and 120s (JDG-07)', () => {
      const lastMsg = createTimestamp(1000);
      const now = createTimestamp(1000 + 90_000); // 90s silence

      const result = service.judgeUser(
        lastMsg,
        { lengths: [50], frequencies: [1] },
        null,
        now,
      );

      // confidence = 1 - (90000 - 60000) / 60000 = 1 - 0.5 = 0.5
      expect(result.confidence).toBeCloseTo(0.5, 2);
    });

    it('confidence reaches 0 at 120s silence', () => {
      const lastMsg = createTimestamp(1000);
      const now = createTimestamp(1000 + 120_000);

      const result = service.judgeUser(
        lastMsg,
        { lengths: [50], frequencies: [1] },
        null,
        now,
      );

      expect(result.confidence).toBe(0);
      expect(result.inferred_stance).toBe('absent');
    });

    it('inferred_stance = absent when confidence = 0 (JDG-07)', () => {
      const lastMsg = createTimestamp(1000);
      const now = createTimestamp(1000 + 200_000); // well past 120s

      const result = service.judgeUser(
        lastMsg,
        { lengths: [200], frequencies: [5] },
        'great work',
        now,
      );

      expect(result.confidence).toBe(0);
      expect(result.inferred_stance).toBe('absent');
    });

    it('uses explicit feedback to infer receptive stance', () => {
      const lastMsg = createTimestamp();
      const now = createTimestamp(lastMsg + 5_000);

      const result = service.judgeUser(
        lastMsg,
        { lengths: [50], frequencies: [1] },
        'thank you, great answer',
        now,
      );

      expect(result.inferred_stance).toBe('receptive');
      expect(result.explicit_signal).toBe('thank you, great answer');
    });

    it('uses explicit feedback to infer resistant stance', () => {
      const lastMsg = createTimestamp();
      const now = createTimestamp(lastMsg + 5_000);

      const result = service.judgeUser(
        lastMsg,
        { lengths: [50], frequencies: [1] },
        'no, that is wrong',
        now,
      );

      expect(result.inferred_stance).toBe('resistant');
    });

    it('detects implicit signals from patterns', () => {
      const lastMsg = createTimestamp();
      const now = createTimestamp(lastMsg + 5_000);

      const result = service.judgeUser(
        lastMsg,
        { lengths: [250, 300], frequencies: [3, 4] },
        null,
        now,
      );

      expect(result.implicit_signals).toContain('verbose_responses');
      expect(result.implicit_signals).toContain('rapid_engagement');
    });
  });

  // ── Triple judgment — channels NEVER merged (JDG-05) ───────────

  describe('runTripleJudgment', () => {
    it('returns all three channels as separate objects (JDG-05)', () => {
      const compass = makeCompassState({ angle: 45 });
      const env = makeEnvironmentState();
      const lastMsg = createTimestamp();

      const cycle = service.runTripleJudgment(
        compass,
        50,
        [],
        env,
        {
          lastMessageAt: lastMsg,
          messagePatterns: { lengths: [100], frequencies: [1] },
          explicitFeedback: null,
          currentTime: createTimestamp(lastMsg + 5_000),
        },
      );

      expect(cycle.self_judgment).toBeDefined();
      expect(cycle.environment_judgment).toBeDefined();
      expect(cycle.user_judgment).toBeDefined();
      expect(cycle.id).toBeTruthy();
      expect(cycle.timestamp).toBeDefined();

      // Verify they are separate objects, not merged
      expect(typeof cycle.self_judgment.coherence_score).toBe('number');
      expect(typeof cycle.environment_judgment.momentum).toBe('string');
      expect(typeof cycle.user_judgment.confidence).toBe('number');
    });
  });

  // ── Contradictions (JDG-06) ────────────────────────────────────

  describe('detectContradictions', () => {
    it('detects conflict: high self + resistant user', () => {
      const compass = makeCompassState({ angle: 45 });
      const env = makeEnvironmentState();
      const lastMsg = createTimestamp();

      const cycle = service.runTripleJudgment(
        compass,
        45, // Perfect alignment → high coherence
        [],
        env,
        {
          lastMessageAt: lastMsg,
          messagePatterns: { lengths: [5], frequencies: [1] },
          explicitFeedback: 'no, wrong',
          currentTime: createTimestamp(lastMsg + 5_000),
        },
      );

      const conflicts = service.detectContradictions(cycle);

      expect(conflicts.length).toBeGreaterThan(0);
      expect(conflicts[0].type).toBe('self_positive_user_negative');
      expect(conflicts[0].channels).toEqual(['self', 'user']);
    });

    it('tracks consecutive conflict count', () => {
      const compass = makeCompassState({ angle: 45 });
      const env = makeEnvironmentState();

      // 3 consecutive cycles with the same conflict
      for (let i = 0; i < 3; i++) {
        const lastMsg = createTimestamp();
        const cycle = service.runTripleJudgment(
          compass,
          45,
          [],
          env,
          {
            lastMessageAt: lastMsg,
            messagePatterns: { lengths: [5], frequencies: [1] },
            explicitFeedback: 'no, wrong',
            currentTime: createTimestamp(lastMsg + 5_000),
          },
        );
        const conflicts = service.detectContradictions(cycle);

        if (i === 2) {
          expect(conflicts[0].consecutive_count).toBe(3);
        }
      }
    });

    it('generates DecisionPoint after 3+ persistent conflict cycles (JDG-06)', () => {
      const compass = makeCompassState({ angle: 45 });
      const env = makeEnvironmentState();

      for (let i = 0; i < 3; i++) {
        const lastMsg = createTimestamp();
        const cycle = service.runTripleJudgment(
          compass,
          45,
          [],
          env,
          {
            lastMessageAt: lastMsg,
            messagePatterns: { lengths: [5], frequencies: [1] },
            explicitFeedback: 'no, wrong',
            currentTime: createTimestamp(lastMsg + 5_000),
          },
        );
        service.detectContradictions(cycle);
      }

      const decision = service.checkPersistentConflicts();
      expect(decision).not.toBeNull();
      expect(decision!.tension).toContain('Persistent conflict');
      expect(decision!.options.length).toBeGreaterThanOrEqual(2);
      expect(decision!.stakes.level).toBe('significant');
    });

    it('returns null when no persistent conflicts', () => {
      expect(service.checkPersistentConflicts()).toBeNull();
    });
  });

  // ── Budget: judgment within 100ms (JDG-08) ─────────────────────

  describe('performance (JDG-08)', () => {
    it('completes triple judgment within 100ms', () => {
      const compass = makeCompassState({ angle: 45 });
      const env = makeEnvironmentState();
      const lastMsg = createTimestamp();

      const start = performance.now();

      service.runTripleJudgment(
        compass,
        50,
        ['self'],
        env,
        {
          lastMessageAt: lastMsg,
          messagePatterns: { lengths: [100, 200, 50], frequencies: [2, 1, 3] },
          explicitFeedback: 'interesting',
          currentTime: createTimestamp(lastMsg + 10_000),
        },
      );

      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(100);
    });
  });
});
