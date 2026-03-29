/**
 * ARIA — Absence Service (Phase 4.3)
 *
 * Processes what happens between sessions: mark deepening, groove
 * promotions, and inertia bumps on reconnect. Absence is not nothing —
 * it is slow sedimentation.
 */

import type { Mark, SedimentLayer, Groove } from '@/features/sediment/types/sediment.types';
import type { MarkId, Timestamp } from '@/types/common';
import { createId, createTimestamp } from '@/types/common';
import { normalizeToUnit, normalizeToSigned } from '@/shared/utils/clamp';

// ── Constants ────────────────────────────────────────────────────

const MS_PER_HOUR = 3_600_000;
const GROOVE_MIN_MARKS = 5;
const GROOVE_STRENGTH_THRESHOLD = 0.6;
const INERTIA_BUMP = 0.1; // CMP-10
const SHORT_ABSENCE_HOURS = 1;
const LONG_ABSENCE_HOURS = 24;

// ── Result types ─────────────────────────────────────────────────

export interface AbsenceResult {
  sediment_compacted: boolean;
  grooves_promoted: number;
  dispositions_formed: number;
}

export interface ReconnectEffects {
  inertia_bump: number;
  groove_promotions: string[];
  absence_mark: Mark;
}

// ── Service ──────────────────────────────────────────────────────

export class AbsenceService {
  /**
   * Called on session disconnect.
   * Runs a final compaction pass: checks for new grooves from existing marks.
   */
  processDisconnect(sediment: SedimentLayer): AbsenceResult {
    const promotions = this.findGroovePromotions(sediment);

    return {
      sediment_compacted: true,
      grooves_promoted: promotions.length,
      dispositions_formed: 0,
    };
  }

  /**
   * Called on session restore.
   * Applies the effects of being away: inertia bump, mark deepening,
   * groove promotions, and an absence mark.
   */
  processReconnect(
    absenceDurationMs: number,
    sediment: SedimentLayer,
  ): ReconnectEffects {
    const hoursAway = Math.ceil(absenceDurationMs / MS_PER_HOUR);

    // Deepen all existing marks by hours of absence
    this.deepenMarks(sediment.marks, hoursAway);

    // Check for groove promotions after deepening
    const promotions = this.findGroovePromotions(sediment);

    // Create the absence mark
    const absenceMark = this.createAbsenceMark(absenceDurationMs);

    return {
      inertia_bump: INERTIA_BUMP,
      groove_promotions: promotions.map((g) => g.theme),
      absence_mark: absenceMark,
    };
  }

  // ── Internal helpers ─────────────────────────────────────────

  /**
   * Deepen all marks by the given depth increment.
   * Mutates marks in place — caller owns the sediment layer.
   */
  private deepenMarks(marks: Mark[], depthIncrease: number): void {
    for (const mark of marks) {
      mark.depth += depthIncrease;
    }
  }

  /**
   * Find themes that have accumulated enough aligned marks
   * to qualify as groove promotions.
   */
  private findGroovePromotions(sediment: SedimentLayer): Groove[] {
    // Group marks by theme
    const themeMap = new Map<string, Mark[]>();
    for (const mark of sediment.marks) {
      const existing = themeMap.get(mark.theme) ?? [];
      existing.push(mark);
      themeMap.set(mark.theme, existing);
    }

    // Existing groove themes — skip those
    const existingThemes = new Set(sediment.grooves.map((g) => g.theme));

    const promotions: Groove[] = [];

    for (const [theme, marks] of themeMap) {
      if (existingThemes.has(theme)) continue;
      if (marks.length < GROOVE_MIN_MARKS) continue;

      const avgValence =
        marks.reduce((sum, m) => sum + m.emotional_valence, 0) / marks.length;

      const strength = normalizeToUnit(marks.length / 10);

      if (strength >= GROOVE_STRENGTH_THRESHOLD) {
        const now = createTimestamp();
        const groove: Groove = {
          id: createId<'GrooveId'>(`groove-${theme}-${Date.now()}`),
          theme,
          mark_count: marks.length,
          average_valence: normalizeToSigned(avgValence),
          strength,
          first_formed: now,
          last_deepened: now,
        };
        promotions.push(groove);
      }
    }

    return promotions;
  }

  /**
   * Create a mark representing the absence itself.
   * Short absences are neutral, long ones carry negative valence.
   */
  private createAbsenceMark(durationMs: number): Mark {
    const hours = durationMs / MS_PER_HOUR;

    let valence: number;
    if (hours <= SHORT_ABSENCE_HOURS) {
      valence = 0; // neutral
    } else if (hours >= LONG_ABSENCE_HOURS) {
      valence = -0.6; // significant negative
    } else {
      // Linear interpolation between neutral and negative
      const t = (hours - SHORT_ABSENCE_HOURS) / (LONG_ABSENCE_HOURS - SHORT_ABSENCE_HOURS);
      valence = -0.6 * t;
    }

    return {
      id: createId<'MarkId'>(`mark-absence-${Date.now()}`),
      theme: 'absence',
      emotional_valence: normalizeToSigned(valence),
      timestamp: createTimestamp(),
      depth: 0,
      origin: 'environment_event',
    };
  }
}
