/**
 * ARIA — Server-side Resonance Service (Phase 2.4)
 *
 * Checks incoming events against accumulated sediment patterns (grooves + marks)
 * stored in SQLite. Returns whether any pattern resonated above threshold.
 *
 * This runs server-side where full sediment history is available.
 */

import { eq } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';
import type {
  ResonancePattern,
  ResonanceScore,
  ResonanceDimension,
} from '@/features/subconscious/types/resonance.types';
import {
  DEFAULT_RESONANCE_CONFIG,
} from '@/features/subconscious/types/resonance.types';
import type { Timestamp } from '@/types/common';
import { isEmbeddingsEnabled } from '@/shared/utils/feature-flags';
import { createMemoryRetrievalService } from '@/server/services/memory-retrieval-service';

type DB = BetterSQLite3Database<typeof schema>;

interface ResonanceCheckInput {
  trigger: string;
  content: string;
}

interface ResonanceCheckOutput {
  above_threshold: boolean;
  patterns: ResonanceScore[];
  score: number;
}

export class ServerResonanceService {
  private config = DEFAULT_RESONANCE_CONFIG;

  /**
   * Check if an incoming event resonates with accumulated sediment patterns.
   * Loads grooves and marks from SQLite, converts to patterns, runs matching.
   */
  async checkPatterns(
    event: ResonanceCheckInput,
    sessionId: string,
    db: DB,
  ): Promise<ResonanceCheckOutput> {
    if (isEmbeddingsEnabled()) {
      return this.scoreWithEmbeddings(event, db);
    }

    const patterns = await this.loadPatterns(sessionId, db);

    if (patterns.length === 0) {
      return { above_threshold: false, patterns: [], score: 0 };
    }

    const scores = this.scorePatterns(event, patterns);

    // Composite score is the max individual score
    const compositeScore = scores.length > 0
      ? Math.max(...scores.map((s) => s.score))
      : 0;

    // Dynamic threshold: use each pattern's own threshold
    const aboveThreshold = scores.some(
      (s) => s.score >= (patterns.find((p) => p.id === s.pattern_id)?.activation_threshold ?? this.config.threshold_ceiling),
    );

    return {
      above_threshold: aboveThreshold,
      patterns: scores.sort((a, b) => b.score - a.score),
      score: compositeScore,
    };
  }

  /**
   * Compute resonance saturation: what fraction of all patterns
   * are currently above a high activation count threshold.
   * 0.0 = nothing resonates, 1.0 = everything resonates (saturated).
   *
   * GEN-29: saturation = activated_patterns / total_patterns
   * A pattern is considered "activated" if its activation_count exceeds
   * the saturation activation threshold (default 5).
   */
  async computeSaturation(
    sessionId: string,
    db: DB,
    activationCountThreshold: number = 5,
  ): Promise<number> {
    const patterns = await this.loadPatterns(sessionId, db);

    if (patterns.length === 0) return 0;

    const activatedCount = patterns.filter(
      (p) => p.activation_count > activationCountThreshold,
    ).length;

    return Math.min(1, Math.max(0, activatedCount / patterns.length));
  }

  /**
   * Load all sediment patterns for a session from the database.
   * Converts grooves and marks into ResonancePattern format.
   */
  protected async loadPatterns(
    sessionId: string,
    db: DB,
  ): Promise<ResonancePattern[]> {
    const patterns: ResonancePattern[] = [];

    // Load grooves — these are the strongest patterns
    const grooves = db
      .select()
      .from(schema.sediment_grooves)
      .all();

    for (const groove of grooves) {
      patterns.push({
        id: `groove:${groove.id}`,
        source: 'groove',
        content: groove.theme,
        activation_threshold: this.calculateThreshold(groove.strength),
        last_activated: groove.last_deepened as Timestamp,
        activation_count: groove.mark_count,
      });
    }

    // Load marks for this session — more recent = more relevant
    const marks = db
      .select()
      .from(schema.sediment_marks)
      .where(eq(schema.sediment_marks.session_id, sessionId))
      .all();

    for (const mark of marks) {
      patterns.push({
        id: `mark:${mark.id}`,
        source: 'mark',
        content: mark.theme,
        activation_threshold: this.calculateThreshold(0.3), // marks have lower base strength
        last_activated: mark.created_at as Timestamp,
        activation_count: 1,
      });
    }

    return patterns;
  }

  /**
   * Semantic scoring path — active when ARIA_EMBEDDINGS_ENABLED=true.
   * Retrieves the top-K most similar memories via cosine similarity and maps
   * them to the same ResonanceCheckOutput shape as the keyword path.
   * Returns a zero-score default when no memories exist yet.
   */
  private async scoreWithEmbeddings(
    event: ResonanceCheckInput,
    db: DB,
  ): Promise<ResonanceCheckOutput> {
    const service = createMemoryRetrievalService(db);
    const query = event.content || event.trigger;
    const results = await service.retrieve(query, { topK: 5 });

    if (results.length === 0) {
      return { above_threshold: false, patterns: [], score: 0 };
    }

    const scores: ResonanceScore[] = results.map((r) => ({
      pattern_id: `embedding:${r.memory.id}`,
      score: r.score,
      dimension: 'thematic' as ResonanceDimension,
    }));

    const compositeScore = Math.max(...scores.map((s) => s.score));
    const aboveThreshold = scores.some(
      (s) => s.score >= this.config.threshold_floor,
    );

    return {
      above_threshold: aboveThreshold,
      patterns: scores.sort((a, b) => b.score - a.score),
      score: compositeScore,
    };
  }

  /**
   * Score each pattern against the incoming event using thematic similarity.
   * Simple keyword overlap scoring — sufficient for v1.
   */
  private scorePatterns(
    event: ResonanceCheckInput,
    patterns: ResonancePattern[],
  ): ResonanceScore[] {
    const eventWords = this.tokenize(event.content);
    const triggerWords = this.tokenize(event.trigger);
    const allWords = new Set([...eventWords, ...triggerWords]);

    return patterns
      .map((pattern) => {
        const patternWords = this.tokenize(pattern.content);
        const overlap = patternWords.filter((w) => allWords.has(w)).length;
        const score = patternWords.length > 0
          ? overlap / patternWords.length
          : 0;

        // Determine dimension based on source type
        const dimension: ResonanceDimension = pattern.source === 'groove'
          ? 'thematic'
          : 'affective';

        return {
          pattern_id: pattern.id,
          score: Math.min(1, score * pattern.activation_count * 0.1 + score),
          dimension,
        };
      })
      .filter((s) => s.score > 0);
  }

  /**
   * Calculate activation threshold based on pattern strength.
   * Stronger patterns have lower thresholds (easier to activate).
   */
  private calculateThreshold(strength: number): number {
    const { threshold_floor, threshold_ceiling } = this.config;
    // Inverse relationship: stronger patterns activate more easily
    return threshold_ceiling - (strength * (threshold_ceiling - threshold_floor));
  }

  /**
   * Tokenize text into lowercase words for matching.
   */
  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }
}

export const serverResonanceService = new ServerResonanceService();
