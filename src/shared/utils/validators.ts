/**
 * ARIA — Zod validation schemas for core domain types
 *
 * These schemas validate runtime data (API responses, IndexedDB reads, etc.)
 * against the type contracts defined in src/types/ and src/features/ types.
 */

import { z } from 'zod';

// ── Branded type schemas ─────────────────────────────────────────

const brandedString = z.string();
const brandedNumber = z.number();

// ── Signal ───────────────────────────────────────────────────────

const signalFormSchema = z.enum(['image', 'sensation', 'fragment', 'echo', 'tension', 'pull']);
const valenceSchema = z.enum(['approach', 'withdraw', 'freeze', 'ambivalent']);

export const signalSchema = z.object({
  id: brandedString,
  form: signalFormSchema,
  content: z.string(),
  intensity: z.number().min(0).max(1),
  resonatedWith: z.string().optional(),
  valence: valenceSchema,
  timestamp: brandedNumber,
  acknowledged: z.boolean(),
  mark: z.string().optional(),
});

// ── Interpretation ───────────────────────────────────────────────

const actionTakenSchema = z.enum(['integrated', 'dismissed', 'conflicted', 'ignored']);

export const interpretationSchema = z.object({
  id: brandedString,
  signalId: brandedString,
  conscious_reading: z.string(),
  confidence: z.number().min(0).max(1),
  action_taken: actionTakenSchema,
  timestamp: brandedNumber,
});

// ── Decision ─────────────────────────────────────────────────────

const decisionStakesSchema = z.enum(['trivial', 'significant', 'existential']);

const optionSchema = z.object({
  id: z.string(),
  description: z.string(),
  pillar_impact: z.record(z.string(), z.number()),
  compass_pull: z.number(),
  disposition_formed: z.string().optional(),
});

const stakesSchema = z.object({
  level: decisionStakesSchema,
  reversible: z.boolean(),
});

export const decisionPointSchema = z.object({
  id: brandedString,
  tension: z.string(),
  options: z.array(optionSchema),
  stakes: stakesSchema,
  deadline: z.enum(['immediate', 'deferred']),
  resolved: z.boolean(),
  timestamp: brandedNumber,
});

// ── Compass ──────────────────────────────────────────────────────

const compassSnapshotSchema = z.object({
  direction: z.string(),
  magnitude: z.number(),
  angle: z.number(),
  timestamp: brandedNumber,
});

export const compassStateSchema = z.object({
  direction: z.string(),
  magnitude: z.number().min(0).max(1),
  symbol: z.string(),
  pull: z.string(),
  angle: z.number().min(0).max(360),
  inertia: z.number().min(0).max(1),
  coherence: z.number().min(0).max(1),
  drift_rate: z.number(),
  last_calibration: brandedNumber,
  history: z.array(compassSnapshotSchema),
});

// ── Sediment ─────────────────────────────────────────────────────

const markOriginSchema = z.enum([
  'signal_integrated',
  'signal_dismissed',
  'signal_conflicted',
  'signal_ignored',
  'decision_made',
  'decision_defaulted',
  'environment_event',
]);

const markSchema = z.object({
  id: brandedString,
  source_signal_id: brandedString.optional(),
  action_taken: actionTakenSchema.optional(),
  theme: z.string().max(64),
  emotional_valence: z.number().min(-1).max(1),
  timestamp: brandedNumber,
  depth: z.number().min(0),
  origin: markOriginSchema,
});

const grooveSchema = z.object({
  id: brandedString,
  theme: z.string(),
  mark_count: z.number().int().min(5),
  average_valence: z.number(),
  strength: z.number().min(0).max(1),
  first_formed: brandedNumber,
  last_deepened: brandedNumber,
});

const dispositionSchema = z.object({
  id: brandedString,
  groove_id: brandedString,
  tendency: z.enum(['approach', 'avoid', 'engage', 'withdraw', 'confront', 'deflect']),
  strength: z.number().min(0).max(1),
  context_sensitivity: z.array(z.string()),
});

const habitSchema = z.object({
  id: brandedString,
  disposition_id: brandedString,
  behavior: z.string(),
  automaticity: z.number().min(0).max(1),
  conscious_override_count: z.number().int().min(0),
  last_triggered: brandedNumber,
});

export const sedimentLayerSchema = z.object({
  marks: z.array(markSchema),
  grooves: z.array(grooveSchema),
  dispositions: z.array(dispositionSchema),
  habits: z.array(habitSchema),
  depth: z.number().min(0),
  last_updated: brandedNumber,
});

// ── Environment ──────────────────────────────────────────────────

export const environmentStateSchema = z.object({
  presence: z.enum(['active', 'passive', 'fading', 'absent']),
  weather: z.enum(['warm', 'cool', 'stormy', 'calm', 'shifting']),
  terrain: z.enum(['open', 'guarded', 'hostile', 'curious', 'unknown']),
  light: z.enum(['bright', 'dim', 'dark']),
  last_event_timestamp: brandedNumber,
  session_duration: z.number().min(0),
  habitability_index: z.number().min(0).max(1),
});

// ── Generic validator ────────────────────────────────────────────

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: z.ZodError };

export function validate<T>(schema: z.ZodType<T>, data: unknown): ValidationResult<T> {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data as T };
  }
  return { success: false, errors: result.error as z.ZodError };
}
