/**
 * ARIA — Event bus types
 *
 * All 24 domain events that flow through the system.
 * Every subsystem communicates exclusively through this bus.
 */

import type { Timestamp, SignalId, DecisionId, MarkId, GrooveId, DispositionId, HabitId, GenerationId } from '@/types/common';
import type { Signal, Valence } from '@/features/consciousness/types/signal.types';
import type { ActionTaken } from '@/features/consciousness/types/interpretation.types';
import type { DecisionPoint, DecisionOutcome } from '@/features/consciousness/types/decision.types';
import type { SelfJudgment, EnvironmentJudgment, UserJudgment, JudgmentCycle } from '@/features/environment/types/judgment.types';
import type { CompassDelta } from '@/features/consciousness/types/compass.types';
import type { Mark, Groove, Disposition, Habit } from '@/features/sediment/types/sediment.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';

export type EventType =
  | 'user:message'
  | 'user:typing_start'
  | 'user:typing_stop'
  | 'user:focus'
  | 'user:blur'
  | 'user:silence'
  | 'user:absence'
  | 'user:return'
  | 'session:connect'
  | 'session:disconnect'
  | 'signal:generated'
  | 'signal:acknowledged'
  | 'signal:ignored'
  | 'resonance:triggered'
  | 'resonance:silent'
  | 'decision:presented'
  | 'decision:made'
  | 'judgment:self'
  | 'judgment:environment'
  | 'judgment:user'
  | 'judgment:complete'
  | 'sediment:mark_added'
  | 'sediment:groove_deepened'
  | 'sediment:disposition_shifted'
  | 'sediment:habit_formed'
  | 'compass:updated'
  | 'pillar:updated'
  | 'environment:changed'
  | 'lifecycle:death_detected'
  | 'lifecycle:generation_born';

/** Type-safe payload map — each event type maps to its specific payload */
export interface EventPayloadMap {
  'user:message': { content: string; timestamp: Timestamp };
  'user:typing_start': { timestamp: Timestamp };
  'user:typing_stop': { timestamp: Timestamp; duration_ms: number };
  'user:focus': { timestamp: Timestamp };
  'user:blur': { timestamp: Timestamp };
  'user:silence': { duration_ms: number; timestamp: Timestamp };
  'user:absence': { last_seen: Timestamp };
  'user:return': { absence_duration_ms: number; timestamp: Timestamp };
  'session:connect': { session_id: string; timestamp: Timestamp };
  'session:disconnect': { session_id: string; reason: string; timestamp: Timestamp };
  'signal:generated': { signal: Signal };
  'signal:acknowledged': { signal_id: SignalId; action: ActionTaken };
  'signal:ignored': { signal_id: SignalId; valence: Valence };
  'resonance:triggered': { signal_id: SignalId; trigger: string; intensity: number };
  'resonance:silent': { duration_ms: number };
  'decision:presented': { decision: DecisionPoint };
  'decision:made': { outcome: DecisionOutcome };
  'judgment:self': { judgment: SelfJudgment; timestamp: Timestamp };
  'judgment:environment': { judgment: EnvironmentJudgment; timestamp: Timestamp };
  'judgment:user': { judgment: UserJudgment; timestamp: Timestamp };
  'judgment:complete': { cycle: JudgmentCycle };
  'sediment:mark_added': { mark: Mark };
  'sediment:groove_deepened': { groove: Groove; delta_strength: number };
  'sediment:disposition_shifted': { disposition: Disposition; previous_strength: number };
  'sediment:habit_formed': { habit: Habit };
  'compass:updated': { delta: CompassDelta; new_angle: number; new_magnitude: number };
  'pillar:updated': { pillar: string; new_value: number; delta: number; source: string };
  'environment:changed': { state: EnvironmentState; changed_fields: string[] };
  'lifecycle:death_detected': {
    generation_id: string;
    cause: string;
    biological_age: number;
  };
  'lifecycle:generation_born': {
    generation_id: string;
    parent_id: string | null;
    number: number;
  };
}

/** A typed event on the bus */
export interface BusEvent<T extends EventType = EventType> {
  type: T;
  payload: EventPayloadMap[T];
  timestamp: Timestamp;
  /** Subsystem that emitted the event */
  source: string;
}
