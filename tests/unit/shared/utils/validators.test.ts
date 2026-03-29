import { describe, it, expect } from 'vitest';
import {
  signalSchema,
  interpretationSchema,
  decisionPointSchema,
  compassStateSchema,
  sedimentLayerSchema,
  environmentStateSchema,
  validate,
} from '@/shared/utils/validators';

describe('validators', () => {
  describe('signalSchema', () => {
    const validSignal = {
      id: 'sig-1',
      form: 'tension',
      content: 'a faint pull toward something unseen',
      intensity: 0.7,
      valence: 'approach',
      timestamp: Date.now(),
      acknowledged: false,
    };

    it('accepts valid signal data', () => {
      const result = validate(signalSchema, validSignal);
      expect(result.success).toBe(true);
    });

    it('accepts optional fields', () => {
      const result = validate(signalSchema, {
        ...validSignal,
        resonatedWith: 'memory of warmth',
        mark: 'faint echo',
      });
      expect(result.success).toBe(true);
    });

    it('rejects intensity > 1', () => {
      const result = validate(signalSchema, { ...validSignal, intensity: 1.5 });
      expect(result.success).toBe(false);
    });

    it('rejects intensity < 0', () => {
      const result = validate(signalSchema, { ...validSignal, intensity: -0.1 });
      expect(result.success).toBe(false);
    });

    it('rejects invalid form', () => {
      const result = validate(signalSchema, { ...validSignal, form: 'scream' });
      expect(result.success).toBe(false);
    });

    it('rejects missing required fields', () => {
      const { id: _, ...partial } = validSignal;
      const result = validate(signalSchema, partial);
      expect(result.success).toBe(false);
    });
  });

  describe('interpretationSchema', () => {
    const validInterp = {
      id: 'int-1',
      signalId: 'sig-1',
      conscious_reading: 'curiosity about the unknown',
      confidence: 0.6,
      action_taken: 'integrated',
      timestamp: Date.now(),
    };

    it('accepts valid interpretation', () => {
      const result = validate(interpretationSchema, validInterp);
      expect(result.success).toBe(true);
    });

    it('rejects confidence > 1', () => {
      const result = validate(interpretationSchema, { ...validInterp, confidence: 2 });
      expect(result.success).toBe(false);
    });

    it('rejects invalid action_taken', () => {
      const result = validate(interpretationSchema, { ...validInterp, action_taken: 'eaten' });
      expect(result.success).toBe(false);
    });
  });

  describe('decisionPointSchema', () => {
    const validDecision = {
      id: 'dec-1',
      tension: 'conflicting drives',
      options: [
        {
          id: 'opt-1',
          description: 'pursue',
          pillar_impact: { self: 0.1 },
          compass_pull: 10,
        },
      ],
      stakes: { level: 'significant', reversible: true },
      deadline: 'deferred',
      resolved: false,
      timestamp: Date.now(),
    };

    it('accepts valid decision point', () => {
      const result = validate(decisionPointSchema, validDecision);
      expect(result.success).toBe(true);
    });

    it('rejects invalid stakes level', () => {
      const result = validate(decisionPointSchema, {
        ...validDecision,
        stakes: { level: 'cosmic', reversible: true },
      });
      expect(result.success).toBe(false);
    });
  });

  describe('compassStateSchema', () => {
    const validCompass = {
      direction: 'curiosity',
      magnitude: 0.8,
      symbol: '→',
      pull: 'toward the new',
      angle: 45,
      inertia: 0.3,
      coherence: 0.9,
      drift_rate: 2.5,
      last_calibration: Date.now(),
      history: [],
    };

    it('accepts valid compass state', () => {
      const result = validate(compassStateSchema, validCompass);
      expect(result.success).toBe(true);
    });

    it('rejects angle > 360', () => {
      const result = validate(compassStateSchema, { ...validCompass, angle: 400 });
      expect(result.success).toBe(false);
    });

    it('rejects magnitude > 1', () => {
      const result = validate(compassStateSchema, { ...validCompass, magnitude: 1.5 });
      expect(result.success).toBe(false);
    });
  });

  describe('sedimentLayerSchema', () => {
    const validLayer = {
      marks: [],
      grooves: [],
      dispositions: [],
      habits: [],
      depth: 0,
      last_updated: Date.now(),
    };

    it('accepts valid empty sediment layer', () => {
      const result = validate(sedimentLayerSchema, validLayer);
      expect(result.success).toBe(true);
    });

    it('accepts sediment layer with marks', () => {
      const result = validate(sedimentLayerSchema, {
        ...validLayer,
        marks: [
          {
            id: 'mk-1',
            theme: 'curiosity',
            emotional_valence: 0.5,
            timestamp: Date.now(),
            depth: 0,
            origin: 'signal_integrated',
          },
        ],
      });
      expect(result.success).toBe(true);
    });

    it('rejects mark with emotional_valence > 1', () => {
      const result = validate(sedimentLayerSchema, {
        ...validLayer,
        marks: [
          {
            id: 'mk-1',
            theme: 'x',
            emotional_valence: 2,
            timestamp: Date.now(),
            depth: 0,
            origin: 'signal_integrated',
          },
        ],
      });
      expect(result.success).toBe(false);
    });

    it('rejects groove with mark_count < 5', () => {
      const result = validate(sedimentLayerSchema, {
        ...validLayer,
        grooves: [
          {
            id: 'gr-1',
            theme: 'x',
            mark_count: 2,
            average_valence: 0.5,
            strength: 0.3,
            first_formed: Date.now(),
            last_deepened: Date.now(),
          },
        ],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('environmentStateSchema', () => {
    const validEnv = {
      presence: 'active',
      weather: 'warm',
      terrain: 'open',
      light: 'bright',
      last_event_timestamp: Date.now(),
      session_duration: 60000,
      habitability_index: 0.85,
    };

    it('accepts valid environment state', () => {
      const result = validate(environmentStateSchema, validEnv);
      expect(result.success).toBe(true);
    });

    it('rejects invalid presence level', () => {
      const result = validate(environmentStateSchema, { ...validEnv, presence: 'lurking' });
      expect(result.success).toBe(false);
    });

    it('rejects habitability_index > 1', () => {
      const result = validate(environmentStateSchema, { ...validEnv, habitability_index: 1.2 });
      expect(result.success).toBe(false);
    });
  });

  describe('validate()', () => {
    it('returns errors object on failure', () => {
      const result = validate(signalSchema, { bogus: true });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.errors).toBeDefined();
        expect(result.errors.issues.length).toBeGreaterThan(0);
      }
    });
  });
});
