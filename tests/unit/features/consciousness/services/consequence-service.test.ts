import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConsequenceService } from '@/features/consciousness/services/consequence-service';
import { useCompassStore, DEFAULT_COMPASS } from '@/features/consciousness/stores/compass-store';
import { eventBus } from '@/shared/events/event-bus';
import type { DecisionOutcome, Option } from '@/features/consciousness/types/decision.types';
import type { DecisionId, Timestamp } from '@/types/common';
import type { BusEvent } from '@/shared/events/event.types';

function makeOption(overrides: Partial<Option> = {}): Option {
  return {
    id: 'opt-1',
    description: 'Test option',
    pillar_impact: { self: 0.1, consequences: -0.2 },
    compass_pull: 15,
    ...overrides,
  };
}

function makeOutcome(overrides: Partial<DecisionOutcome> = {}): DecisionOutcome {
  return {
    decisionId: 'dec-1' as DecisionId,
    chosenOptionId: 'opt-1',
    closedPaths: [],
    regret_potential: 0.3,
    marks_generated: [],
    compass_influence: { angle: 15, magnitude: 0.1 },
    timestamp: Date.now() as Timestamp,
    ...overrides,
  };
}

describe('ConsequenceService', () => {
  let service: ConsequenceService;

  beforeEach(() => {
    service = new ConsequenceService();
    useCompassStore.getState().reset();
    eventBus.clear();
  });

  // ── calculateConsequence ───────────────────────────────────────

  it('produces correct pillar impacts from chosen option', () => {
    const option = makeOption({ pillar_impact: { self: 0.3, agency: -0.1 } });
    const outcome = makeOutcome();

    const consequence = service.calculateConsequence(outcome, option);

    expect(consequence.pillar_impacts).toEqual({ self: 0.3, agency: -0.1 });
    expect(consequence.decisionId).toBe('dec-1');
  });

  it('compass pull has higher magnitude for high regret_potential', () => {
    const option = makeOption({ compass_pull: 20 });

    const lowRegret = service.calculateConsequence(
      makeOutcome({ regret_potential: 0.3 }),
      option,
    );
    const highRegret = service.calculateConsequence(
      makeOutcome({ regret_potential: 0.8 }),
      option,
    );

    expect(lowRegret.compass_pull.magnitude).toBe(0.1);
    expect(highRegret.compass_pull.magnitude).toBe(0.3);
    expect(lowRegret.compass_pull.angle).toBe(20);
    expect(highRegret.compass_pull.angle).toBe(20);
  });

  it('generates sediment marks for closed paths (significant/existential decisions)', () => {
    const closedOption = makeOption({ id: 'opt-2', description: 'the road not taken' });
    const outcome = makeOutcome({
      closedPaths: [closedOption],
    });

    const consequence = service.calculateConsequence(outcome, makeOption());

    expect(consequence.sediment_marks).toContain('closed_path:the road not taken');
    expect(consequence.sediment_marks).toContain('decision:dec-1');
  });

  it('trivial decisions produce minimal consequences (no closed paths)', () => {
    const option = makeOption({ pillar_impact: {}, compass_pull: 0 });
    const outcome = makeOutcome({ closedPaths: [], regret_potential: 0.1 });

    const consequence = service.calculateConsequence(outcome, option);

    expect(Object.keys(consequence.pillar_impacts)).toHaveLength(0);
    expect(consequence.compass_pull.magnitude).toBe(0.1);
    expect(consequence.sediment_marks).toHaveLength(1); // only decision:id
  });

  // ── applyConsequence ───────────────────────────────────────────

  it('applies compass pull via applyDelta (respects inertia)', () => {
    const consequence = service.calculateConsequence(
      makeOutcome({ regret_potential: 0.8 }),
      makeOption({ compass_pull: 30 }),
    );

    const initialAngle = useCompassStore.getState().compass.angle;

    service.applyConsequence(consequence);

    const state = useCompassStore.getState();
    // applyDelta shifts angle by consequence.compass_pull.angle
    const expectedAngle = (initialAngle + 30) % 360;
    expect(state.compass.angle).toBeCloseTo(expectedAngle, 5);
  });

  it('violations cost 2.5x — calls violatePillar for negative deltas', () => {
    const option = makeOption({ pillar_impact: { self: -0.1 } });
    const consequence = service.calculateConsequence(makeOutcome(), option);

    const initialSelf = useCompassStore.getState().pillars.self.current;

    service.applyConsequence(consequence);

    const newSelf = useCompassStore.getState().pillars.self.current;
    // violatePillar applies -0.05 (VIOLATE_COST from compass-store)
    expect(newSelf).toBeCloseTo(initialSelf - 0.05, 5);
  });

  it('alignments reward +0.02 — calls alignPillar for positive deltas', () => {
    const option = makeOption({ pillar_impact: { self: 0.1 } });
    const consequence = service.calculateConsequence(makeOutcome(), option);

    const initialSelf = useCompassStore.getState().pillars.self.current;

    service.applyConsequence(consequence);

    const newSelf = useCompassStore.getState().pillars.self.current;
    // alignPillar applies +0.02 (ALIGN_REWARD from compass-store)
    expect(newSelf).toBeCloseTo(initialSelf + 0.02, 5);
  });

  it('emits sediment:mark_added events for each mark', () => {
    const events: BusEvent<'sediment:mark_added'>[] = [];
    eventBus.on('sediment:mark_added', (e) => events.push(e));

    const closedOption = makeOption({ id: 'opt-2', description: 'lost opportunity' });
    const consequence = service.calculateConsequence(
      makeOutcome({ closedPaths: [closedOption] }),
      makeOption(),
    );

    service.applyConsequence(consequence);

    // 2 marks: closed_path + decision
    expect(events).toHaveLength(2);
    expect(events[0].payload.mark.theme).toBe('closed_path:lost opportunity');
    expect(events[1].payload.mark.theme).toBe('decision:dec-1');
    expect(events[0].payload.mark.origin).toBe('decision_made');
  });

  it('emits compass:updated through applyDelta', () => {
    const events: BusEvent<'compass:updated'>[] = [];
    eventBus.on('compass:updated', (e) => events.push(e));

    const consequence = service.calculateConsequence(
      makeOutcome(),
      makeOption({ compass_pull: 10 }),
    );

    service.applyConsequence(consequence);

    // applyDelta emits compass:updated
    expect(events.length).toBeGreaterThanOrEqual(1);
    expect(events[0].payload.delta.source).toBe('judgment');
  });
});
