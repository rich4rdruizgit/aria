/**
 * ARIA — Judgment Service (JDG-01 → JDG-08)
 *
 * Three channels of judgment: self, environment, user.
 * They are NEVER merged into a single score (JDG-05).
 */

import type { CompassState } from '@/features/consciousness/types/compass.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';
import type {
  SelfJudgment,
  EnvironmentJudgment,
  UserJudgment,
  JudgmentCycle,
  JudgmentConflict,
  ConversationMomentum,
  TopicDepth,
  TensionLevel,
  UserStance,
} from '@/features/environment/types/judgment.types';
import type { DecisionPoint } from '@/features/consciousness/types/decision.types';
import type { Timestamp } from '@/types/common';
import { createTimestamp, createId } from '@/types/common';
import { clamp } from '@/shared/utils/clamp';

// ── Conflict detection thresholds ─────────────────────────────────

const PERSISTENT_CONFLICT_THRESHOLD = 3;

// ── Helper: generate unique ID ────────────────────────────────────

let cycleCounter = 0;
function nextCycleId(): string {
  return `jdg-cycle-${++cycleCounter}-${Date.now()}`;
}

// ── Judgment Service ──────────────────────────────────────────────

export class JudgmentService {
  private conflictHistory: JudgmentConflict[] = [];
  private lowCoherenceCycles = 0;

  /**
   * JDG-02: Self-judgment — coherence from compass deviation.
   *
   * - deviation = abs(compassAngle - responseDirection) % 360
   * - coherence = 1 - min(deviation / 90, 1)
   * - Violated pillars: -0.1 per violation
   * - Low coherence when deviation > 30 for 5+ cycles (CMP-04)
   */
  judgeSelf(
    compassState: CompassState,
    responseDirection: number,
    violatedPillars: string[],
  ): SelfJudgment {
    let deviation = Math.abs(compassState.angle - responseDirection) % 360;
    if (deviation > 180) deviation = 360 - deviation;

    let coherence = 1 - Math.min(deviation / 90, 1);
    coherence -= violatedPillars.length * 0.1;
    coherence = clamp(coherence, 0, 1);

    // Track low coherence cycles (CMP-04)
    if (deviation > 30) {
      this.lowCoherenceCycles++;
    } else {
      this.lowCoherenceCycles = 0;
    }

    // If deviation > 30 for 5+ cycles, force coherence below 0.5
    if (this.lowCoherenceCycles >= 5) {
      coherence = Math.min(coherence, 0.49);
    }

    return {
      coherence_score: coherence,
      violated_pillars: [...violatedPillars],
      compass_deviation: deviation,
    };
  }

  /**
   * JDG-03: Environment judgment — momentum, depth, tension from environment.
   */
  judgeEnvironment(environmentState: EnvironmentState): EnvironmentJudgment {
    const momentum = this.deriveMomentum(environmentState);
    const depth = this.deriveDepth(environmentState);
    const tension = this.deriveTension(environmentState);

    const narrativeParts: string[] = [];
    if (environmentState.presence === 'absent') {
      narrativeParts.push('The space is empty.');
    } else if (environmentState.presence === 'fading') {
      narrativeParts.push('Presence is fading.');
    }

    if (environmentState.weather === 'stormy') {
      narrativeParts.push('The atmosphere is turbulent.');
    } else if (environmentState.weather === 'warm') {
      narrativeParts.push('The atmosphere is warm and inviting.');
    }

    if (environmentState.terrain === 'hostile') {
      narrativeParts.push('The ground feels hostile.');
    } else if (environmentState.terrain === 'open') {
      narrativeParts.push('The terrain is open and receptive.');
    }

    const narrativeReading =
      narrativeParts.length > 0
        ? narrativeParts.join(' ')
        : 'The environment is stable.';

    return {
      momentum,
      depth,
      tension,
      narrative_reading: narrativeReading,
    };
  }

  /**
   * JDG-04 & JDG-07: User judgment — inferred stance with confidence decay.
   *
   * - silence < 60s: confidence = 1.0
   * - 60s <= silence < 120s: confidence decays linearly
   * - silence >= 120s: confidence = 0, stance = 'absent'
   */
  judgeUser(
    lastMessageAt: Timestamp,
    messagePatterns: { lengths: number[]; frequencies: number[] },
    explicitFeedback: string | null,
    currentTime?: Timestamp,
  ): UserJudgment {
    const now = currentTime ?? createTimestamp();
    const silenceMs = now - lastMessageAt;

    let confidence: number;
    if (silenceMs < 60_000) {
      confidence = 1.0;
    } else if (silenceMs < 120_000) {
      confidence = 1 - (silenceMs - 60_000) / 60_000;
    } else {
      confidence = 0;
    }
    confidence = clamp(confidence, 0, 1);

    // Infer stance
    let inferredStance: UserStance;
    if (confidence === 0) {
      inferredStance = 'absent';
    } else {
      inferredStance = this.inferStance(messagePatterns, explicitFeedback);
    }

    // Implicit signals
    const implicitSignals: string[] = [];
    if (messagePatterns.lengths.length > 0) {
      const avgLength =
        messagePatterns.lengths.reduce((a, b) => a + b, 0) / messagePatterns.lengths.length;
      if (avgLength > 200) implicitSignals.push('verbose_responses');
      if (avgLength < 20) implicitSignals.push('terse_responses');
    }

    if (messagePatterns.frequencies.length > 0) {
      const avgFreq =
        messagePatterns.frequencies.reduce((a, b) => a + b, 0) /
        messagePatterns.frequencies.length;
      if (avgFreq > 2) implicitSignals.push('rapid_engagement');
      if (avgFreq < 0.5) implicitSignals.push('slow_engagement');
    }

    return {
      explicit_signal: explicitFeedback,
      implicit_signals: implicitSignals,
      inferred_stance: inferredStance,
      confidence,
    };
  }

  /**
   * Run all three judgment channels in one cycle.
   * Channels are NEVER merged (JDG-05).
   */
  runTripleJudgment(
    compassState: CompassState,
    responseDirection: number,
    violatedPillars: string[],
    environmentState: EnvironmentState,
    userContext: {
      lastMessageAt: Timestamp;
      messagePatterns: { lengths: number[]; frequencies: number[] };
      explicitFeedback: string | null;
      currentTime?: Timestamp;
    },
  ): JudgmentCycle {
    const selfJudgment = this.judgeSelf(compassState, responseDirection, violatedPillars);
    const envJudgment = this.judgeEnvironment(environmentState);
    const userJudgment = this.judgeUser(
      userContext.lastMessageAt,
      userContext.messagePatterns,
      userContext.explicitFeedback,
      userContext.currentTime,
    );

    return {
      id: nextCycleId(),
      self_judgment: selfJudgment,
      environment_judgment: envJudgment,
      user_judgment: userJudgment,
      timestamp: createTimestamp(),
    };
  }

  /**
   * JDG-06: Detect contradictions between channels.
   * e.g. high self-coherence + negative user stance → conflict.
   */
  detectContradictions(cycle: JudgmentCycle): JudgmentConflict[] {
    const conflicts: JudgmentConflict[] = [];

    // High self + negative user → conflict
    if (
      cycle.self_judgment.coherence_score > 0.7 &&
      cycle.user_judgment.inferred_stance === 'resistant'
    ) {
      const existing = this.conflictHistory.find(
        (c) => c.type === 'self_positive_user_negative',
      );
      const consecutiveCount = existing ? existing.consecutive_count + 1 : 1;

      conflicts.push({
        type: 'self_positive_user_negative',
        channels: ['self', 'user'],
        severity: 0.7,
        consecutive_count: consecutiveCount,
      });
    }

    // Low self + positive user → misalignment
    if (
      cycle.self_judgment.coherence_score < 0.3 &&
      cycle.user_judgment.inferred_stance === 'receptive'
    ) {
      const existing = this.conflictHistory.find(
        (c) => c.type === 'self_negative_user_positive',
      );
      const consecutiveCount = existing ? existing.consecutive_count + 1 : 1;

      conflicts.push({
        type: 'self_negative_user_positive',
        channels: ['self', 'user'],
        severity: 0.5,
        consecutive_count: consecutiveCount,
      });
    }

    // Stormy environment + receptive user → env-user mismatch
    if (
      cycle.environment_judgment.tension === 'escalated' &&
      cycle.user_judgment.inferred_stance === 'receptive'
    ) {
      const existing = this.conflictHistory.find(
        (c) => c.type === 'environment_tense_user_receptive',
      );
      const consecutiveCount = existing ? existing.consecutive_count + 1 : 1;

      conflicts.push({
        type: 'environment_tense_user_receptive',
        channels: ['environment', 'user'],
        severity: 0.4,
        consecutive_count: consecutiveCount,
      });
    }

    // Update history: replace existing conflicts of the same type, add new ones
    for (const conflict of conflicts) {
      const idx = this.conflictHistory.findIndex((c) => c.type === conflict.type);
      if (idx >= 0) {
        this.conflictHistory[idx] = conflict;
      } else {
        this.conflictHistory.push(conflict);
      }
    }

    // Remove resolved conflicts (types not in current cycle)
    const activeTypes = new Set(conflicts.map((c) => c.type));
    this.conflictHistory = this.conflictHistory.filter((c) => activeTypes.has(c.type));

    return conflicts;
  }

  /**
   * JDG-06: If contradiction persists 3+ cycles, generate a DecisionPoint.
   */
  checkPersistentConflicts(): DecisionPoint | null {
    const persistent = this.conflictHistory.find(
      (c) => c.consecutive_count >= PERSISTENT_CONFLICT_THRESHOLD,
    );

    if (!persistent) return null;

    return {
      id: createId<'DecisionId'>(`decision-conflict-${persistent.type}-${Date.now()}`),
      tension: `Persistent conflict: ${persistent.type} (${persistent.consecutive_count} cycles)`,
      options: [
        {
          id: 'adapt',
          description: 'Adjust behavior to resolve the contradiction',
          pillar_impact: {},
          compass_pull: 10,
        },
        {
          id: 'hold',
          description: 'Maintain current course despite contradiction',
          pillar_impact: {},
          compass_pull: 0,
        },
      ],
      stakes: { level: 'significant', reversible: true },
      deadline: 'deferred',
      resolved: false,
      timestamp: createTimestamp(),
    };
  }

  /** Reset internal state — useful for testing */
  reset(): void {
    this.conflictHistory = [];
    this.lowCoherenceCycles = 0;
    cycleCounter = 0;
  }

  // ── Private helpers ──────────────────────────────────────────────

  private deriveMomentum(env: EnvironmentState): ConversationMomentum {
    if (env.presence === 'absent') return 'stalled';
    if (env.presence === 'fading') return 'decelerating';
    if (env.weather === 'warm' && env.presence === 'active') return 'accelerating';
    return 'steady';
  }

  private deriveDepth(env: EnvironmentState): TopicDepth {
    if (env.light === 'bright' && env.terrain === 'open') return 'deep';
    if (env.light === 'bright' || env.terrain === 'curious') return 'engaged';
    if (env.light === 'dark') return 'surface';
    return 'surface';
  }

  private deriveTension(env: EnvironmentState): TensionLevel {
    if (env.weather === 'stormy' && env.terrain === 'hostile') return 'escalated';
    if (env.weather === 'stormy' || env.terrain === 'hostile') return 'surfaced';
    if (env.weather === 'shifting' || env.terrain === 'guarded') return 'latent';
    return 'absent';
  }

  private inferStance(
    messagePatterns: { lengths: number[]; frequencies: number[] },
    explicitFeedback: string | null,
  ): UserStance {
    // Explicit feedback takes priority
    if (explicitFeedback) {
      const lower = explicitFeedback.toLowerCase();
      if (lower.includes('thank') || lower.includes('great') || lower.includes('good')) {
        return 'receptive';
      }
      if (lower.includes('no') || lower.includes('wrong') || lower.includes('bad')) {
        return 'resistant';
      }
    }

    // Infer from patterns
    if (messagePatterns.lengths.length === 0) return 'neutral';

    const avgLength =
      messagePatterns.lengths.reduce((a, b) => a + b, 0) / messagePatterns.lengths.length;

    if (avgLength > 100) return 'receptive';
    if (avgLength < 10) return 'resistant';

    return 'neutral';
  }
}

export const judgmentService = new JudgmentService();
