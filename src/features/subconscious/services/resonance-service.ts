/**
 * ARIA — Resonance Service (RES-01 → RES-08)
 *
 * Detects when subconscious patterns resonate with current stimuli.
 * Uses dynamic thresholds influenced by sediment depth, time, tensions, and coherence.
 */

import { createTimestamp } from '@/types/common';
import type { Timestamp } from '@/types/common';
import { clamp } from '@/shared/utils/clamp';
import type {
  ResonanceConfig,
  ResonanceEvent,
  ResonancePattern,
  ResonanceScore,
  ResonanceTrigger,
} from '@/features/subconscious/types/resonance.types';
import { DEFAULT_RESONANCE_CONFIG } from '@/features/subconscious/types/resonance.types';

const MAX_HISTORY = 50; // RES-07

interface ResonanceContext {
  sedimentDepth: number;
  timeSinceLastActivation: number;
  activeTensions: number;
  compassCoherence: number;
}

export class ResonanceService {
  private config: ResonanceConfig;
  private history: ResonanceEvent[];
  private lastActivation: Timestamp | null;
  private refractoryUntil: Timestamp | null;

  constructor(config?: Partial<ResonanceConfig>) {
    this.config = { ...DEFAULT_RESONANCE_CONFIG, ...config };
    this.history = [];
    this.lastActivation = null;
    this.refractoryUntil = null;
  }

  checkResonance(
    event: { trigger: ResonanceTrigger; content: string },
    patterns: ResonancePattern[],
    context: ResonanceContext,
  ): ResonanceEvent {
    const now = createTimestamp();

    // Match all patterns
    const matched: ResonanceScore[] = patterns
      .map((p) => this.matchPattern(event.content, p))
      .filter((s) => s.score > 0);

    // Find strongest
    const strongest =
      matched.length > 0
        ? matched.reduce((best, curr) => (curr.score > best.score ? curr : best))
        : null;

    // Calculate dynamic threshold
    const threshold = this.calculateThreshold(context);

    const aboveThreshold = strongest !== null && strongest.score >= threshold;

    // Update refractory state if above threshold
    if (aboveThreshold) {
      // Check if this is a consecutive activation (within window)
      if (
        this.lastActivation !== null &&
        now - this.lastActivation < this.config.consecutive_window_ms
      ) {
        this.refractoryUntil = createTimestamp(now + this.config.refractory_period_ms);
      }
      this.lastActivation = now;
    }

    const resonanceEvent: ResonanceEvent = {
      id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      trigger: event.trigger,
      trigger_content: event.content,
      matched_patterns: matched,
      strongest_match: strongest,
      above_threshold: aboveThreshold,
      timestamp: now,
    };

    // Keep history capped at MAX_HISTORY (RES-07)
    this.history.push(resonanceEvent);
    if (this.history.length > MAX_HISTORY) {
      this.history = this.history.slice(-MAX_HISTORY);
    }

    return resonanceEvent;
  }

  /** Dynamic threshold calculation (RES-02, RES-03, RES-08) */
  private calculateThreshold(context: ResonanceContext): number {
    const base = 0.5;

    // Deeper sediment = lower threshold (more sensitive)
    const sedimentFactor = -0.1 * Math.min(context.sedimentDepth / 10, 1);

    // Longer silence = lower threshold (more sensitive)
    const timeFactor = -0.05 * Math.min(context.timeSinceLastActivation / 60_000, 1);

    // More tensions = lower threshold (more sensitive)
    const tensionFactor = -0.05 * Math.min(context.activeTensions / 3, 1);

    // Higher coherence = higher threshold (less sensitive — stable compass)
    const coherenceFactor = 0.1 * context.compassCoherence;

    let threshold = base + sedimentFactor + timeFactor + tensionFactor + coherenceFactor;

    // Refractory bonus: consecutive activations raise the threshold (RES-08)
    if (this.isInRefractory()) {
      threshold += this.config.refractory_bonus;
    }

    // Clamp to [floor, ceiling] (RES-03)
    return clamp(threshold, this.config.threshold_floor, this.config.threshold_ceiling);
  }

  /** Pattern matching — keyword overlap similarity */
  private matchPattern(eventContent: string, pattern: ResonancePattern): ResonanceScore {
    const eventWords = new Set(
      eventContent
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 2),
    );
    const patternWords = pattern.content
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

    if (patternWords.length === 0) {
      return { pattern_id: pattern.id, score: 0, dimension: 'thematic' };
    }

    const overlap = patternWords.filter((w) => eventWords.has(w)).length;
    const score = clamp(overlap / patternWords.length, 0, 1);

    // Determine dimension based on pattern source
    const dimension =
      pattern.source === 'disposition'
        ? 'affective'
        : pattern.source === 'mark'
          ? 'temporal'
          : 'thematic';

    return { pattern_id: pattern.id, score, dimension };
  }

  /** Check if currently in refractory period (RES-08) */
  private isInRefractory(): boolean {
    if (this.refractoryUntil === null) return false;
    return Date.now() < this.refractoryUntil;
  }

  getHistory(): ResonanceEvent[] {
    return [...this.history];
  }
}
