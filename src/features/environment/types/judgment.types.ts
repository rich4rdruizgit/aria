/**
 * ARIA — Judgment types (JDG-01 → JDG-08)
 *
 * Three channels of judgment feed the compass and pillar system:
 * self-evaluation, environment reading, and user stance inference.
 */

import type { Timestamp } from '@/types/common';

export type JudgmentChannel = 'self' | 'environment' | 'user';

export type ConversationMomentum =
  | 'accelerating'
  | 'steady'
  | 'decelerating'
  | 'stalled';

export type TopicDepth = 'surface' | 'engaged' | 'deep' | 'vulnerable';
export type TensionLevel = 'absent' | 'latent' | 'surfaced' | 'escalated';
export type UserStance = 'receptive' | 'resistant' | 'neutral' | 'absent';

export interface SelfJudgment {
  /** How internally coherent ARIA's behavior is: 0.0 – 1.0 */
  coherence_score: number;
  /** Pillars whose values were contradicted by recent behavior */
  violated_pillars: string[];
  /** Degrees of deviation from the compass heading */
  compass_deviation: number;
}

export interface EnvironmentJudgment {
  momentum: ConversationMomentum;
  depth: TopicDepth;
  tension: TensionLevel;
  /** Qualitative narrative reading of the conversational environment */
  narrative_reading: string;
}

export interface UserJudgment {
  /** Direct user feedback, if any */
  explicit_signal: string | null;
  /** Inferred cues (tone, timing, phrasing) */
  implicit_signals: string[];
  inferred_stance: UserStance;
  /** Confidence in the inference — decays with user absence: 0.0 – 1.0 */
  confidence: number;
}

export interface JudgmentCycle {
  id: string;
  self_judgment: SelfJudgment;
  environment_judgment: EnvironmentJudgment;
  user_judgment: UserJudgment;
  timestamp: Timestamp;
}

export interface JudgmentConflict {
  /** Conflict descriptor, e.g. 'self_positive_user_negative' */
  type: string;
  channels: [JudgmentChannel, JudgmentChannel];
  /** Severity of the conflict: 0.0 – 1.0 */
  severity: number;
  /** How many consecutive cycles this conflict has persisted */
  consecutive_count: number;
}
