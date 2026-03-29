import { describe, it, expect, beforeEach } from 'vitest';
import { DecisionService } from '@/features/consciousness/services/decision-service';
import type { Option, Stakes } from '@/features/consciousness/types/decision.types';
import { eventBus } from '@/shared/events/event-bus';

function makeOptions(count = 3): Option[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `opt-${i}`,
    description: `Option ${i}`,
    pillar_impact: { authenticity: 0.1 * (i + 1) },
    compass_pull: 10 * (i + 1),
    disposition_formed: i === 0 ? 'cautious' : undefined,
  }));
}

function makeStakes(level: 'trivial' | 'significant' | 'existential' = 'significant'): Stakes {
  return {
    level,
    reversible: level !== 'existential',
  };
}

describe('DecisionService', () => {
  let service: DecisionService;

  beforeEach(() => {
    service = new DecisionService();
    eventBus.clear();
  });

  describe('createDecision', () => {
    it('creates a DecisionPoint with options and stakes', () => {
      const options = makeOptions();
      const stakes = makeStakes();
      const decision = service.createDecision('facing a crossroads', options, stakes);

      expect(decision.id).toBeTruthy();
      expect(decision.tension).toBe('facing a crossroads');
      expect(decision.options).toHaveLength(3);
      expect(decision.stakes.level).toBe('significant');
      expect(decision.resolved).toBe(false);
      expect(decision.deadline).toBe('deferred');
      expect(decision.timestamp).toBeGreaterThan(0);
    });

    it('emits decision:presented event', () => {
      let emitted = false;
      eventBus.on('decision:presented', () => {
        emitted = true;
      });

      service.createDecision('test', makeOptions(), makeStakes());
      expect(emitted).toBe(true);
    });
  });

  describe('max active decisions (DEC-08)', () => {
    it('allows up to 3 active decisions', () => {
      service.createDecision('d1', makeOptions(), makeStakes());
      service.createDecision('d2', makeOptions(), makeStakes());
      service.createDecision('d3', makeOptions(), makeStakes());

      expect(service.getActiveDecisions()).toHaveLength(3);
    });

    it('4th decision forces oldest deferred to default resolution', () => {
      const d1 = service.createDecision('d1', makeOptions(), makeStakes(), 'deferred');
      service.createDecision('d2', makeOptions(), makeStakes(), 'deferred');
      service.createDecision('d3', makeOptions(), makeStakes(), 'deferred');

      // 4th: should force d1 to default
      service.createDecision('d4', makeOptions(), makeStakes());

      expect(service.getActiveDecisions()).toHaveLength(3);
      // d1 should be resolved via default
      const outcomes = service.getOutcomes();
      expect(outcomes).toHaveLength(1);
      expect(outcomes[0].decisionId).toBe(d1.id);
      expect(outcomes[0].marks_generated).toContain('defaulted');
    });
  });

  describe('resolveDecision', () => {
    it('produces DecisionOutcome with regret_potential', () => {
      const decision = service.createDecision('test', makeOptions(), makeStakes());
      const outcome = service.resolveDecision(decision.id, 'opt-1');

      expect(outcome.decisionId).toBe(decision.id);
      expect(outcome.chosenOptionId).toBe('opt-1');
      expect(outcome.regret_potential).toBeGreaterThanOrEqual(0);
      expect(outcome.regret_potential).toBeLessThanOrEqual(1);
      expect(outcome.timestamp).toBeGreaterThan(0);
    });

    it('emits decision:made event', () => {
      let emitted = false;
      eventBus.on('decision:made', () => {
        emitted = true;
      });

      const decision = service.createDecision('test', makeOptions(), makeStakes());
      service.resolveDecision(decision.id, 'opt-0');
      expect(emitted).toBe(true);
    });

    it('removes resolved decision from active list', () => {
      const decision = service.createDecision('test', makeOptions(), makeStakes());
      service.resolveDecision(decision.id, 'opt-0');

      expect(service.getActiveDecisions()).toHaveLength(0);
      expect(service.getOutcomes()).toHaveLength(1);
    });

    it('throws for unknown decision', () => {
      expect(() =>
        service.resolveDecision('nonexistent' as any, 'opt-0'),
      ).toThrow('not found');
    });

    it('throws for unknown option', () => {
      const decision = service.createDecision('test', makeOptions(), makeStakes());
      expect(() =>
        service.resolveDecision(decision.id, 'nonexistent'),
      ).toThrow('not found');
    });
  });

  describe('existential decisions (DEC-04)', () => {
    it('records closedPaths for existential decisions (irreversible)', () => {
      const stakes = makeStakes('existential');
      const options = makeOptions();
      const decision = service.createDecision('life change', options, stakes);
      const outcome = service.resolveDecision(decision.id, 'opt-0');

      // Unchosen options become closed paths
      expect(outcome.closedPaths).toHaveLength(2);
      expect(outcome.closedPaths.map((p) => p.id)).toContain('opt-1');
      expect(outcome.closedPaths.map((p) => p.id)).toContain('opt-2');
    });
  });

  describe('trivial decisions (DEC-04)', () => {
    it('leave no closed paths', () => {
      const stakes = makeStakes('trivial');
      const decision = service.createDecision('coffee or tea', makeOptions(2), stakes);
      const outcome = service.resolveDecision(decision.id, 'opt-0');

      expect(outcome.closedPaths).toHaveLength(0);
    });
  });

  describe('regret potential (DEC-06, DEC-07)', () => {
    it('existential decisions have higher base regret', () => {
      const trivialDec = service.createDecision(
        't',
        makeOptions(),
        makeStakes('trivial'),
      );
      const trivialOutcome = service.resolveDecision(trivialDec.id, 'opt-0');

      const existentialDec = service.createDecision(
        'e',
        makeOptions(),
        makeStakes('existential'),
      );
      const existentialOutcome = service.resolveDecision(existentialDec.id, 'opt-0');

      expect(existentialOutcome.regret_potential).toBeGreaterThan(trivialOutcome.regret_potential);
    });

    it('regret_potential > 0.6 is possible with existential stakes and high compass pull', () => {
      const highPullOptions: Option[] = [
        {
          id: 'opt-chosen',
          description: 'Chosen',
          pillar_impact: {},
          compass_pull: 5,
        },
        {
          id: 'opt-a',
          description: 'Path A',
          pillar_impact: {},
          compass_pull: 40,
        },
        {
          id: 'opt-b',
          description: 'Path B',
          pillar_impact: {},
          compass_pull: 45,
        },
        {
          id: 'opt-c',
          description: 'Path C',
          pillar_impact: {},
          compass_pull: 35,
        },
      ];

      const decision = service.createDecision(
        'major life choice',
        highPullOptions,
        makeStakes('existential'),
      );
      const outcome = service.resolveDecision(decision.id, 'opt-chosen');

      // existential base 0.4 + option factor (3/4 * 0.3 = 0.225) + alignment factor (45/45 * 0.3 = 0.3)
      // = 0.925, clamped to 1.0
      expect(outcome.regret_potential).toBeGreaterThan(0.6);
    });
  });

  describe('deferred deadlines forced by higher-stakes arrival (DEC-05)', () => {
    it('forces oldest deferred when new decision arrives at capacity', () => {
      const d1 = service.createDecision('d1', makeOptions(), makeStakes('trivial'), 'deferred');
      service.createDecision('d2', makeOptions(), makeStakes('significant'), 'deferred');
      service.createDecision('d3', makeOptions(), makeStakes('significant'), 'immediate');

      // At capacity — d1 (deferred, trivial) should be forced out
      service.createDecision('d4', makeOptions(), makeStakes('existential'));

      const outcomes = service.getOutcomes();
      expect(outcomes).toHaveLength(1);
      expect(outcomes[0].decisionId).toBe(d1.id);
    });
  });
});
