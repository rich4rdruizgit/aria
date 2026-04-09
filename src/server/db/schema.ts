/**
 * ARIA — Drizzle ORM schema for SQLite
 *
 * All tables that persist ARIA's consciousness state across sessions.
 * JSON fields are stored as TEXT and parsed at the service layer.
 */

import { sqliteTable, text, integer, real, blob } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ── Sessions ─────────────────────────────────────────────────────

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  started_at: integer('started_at').notNull(),
  last_activity_at: integer('last_activity_at').notNull(),
  compass_state: text('compass_state'), // JSON stringified CompassState
  pillar_state: text('pillar_state'), // JSON stringified PillarState
  created_at: integer('created_at').notNull(),
  updated_at: integer('updated_at').notNull(),
});

// ── Messages ─────────────────────────────────────────────────────

export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  session_id: text('session_id').references(() => sessions.id),
  role: text('role').notNull(), // 'user' | 'aria'
  content: text('content').notNull(),
  created_at: integer('created_at').notNull(),
});

// ── Signals ──────────────────────────────────────────────────────

export const signals = sqliteTable('signals', {
  id: text('id').primaryKey(),
  session_id: text('session_id').references(() => sessions.id),
  form: text('form').notNull(),
  content: text('content').notNull(),
  intensity: real('intensity').notNull(),
  valence: text('valence').notNull(),
  acknowledged: integer('acknowledged', { mode: 'boolean' })
    .notNull()
    .default(false),
  mark: text('mark'),
  created_at: integer('created_at').notNull(),
});

// ── Interpretations ──────────────────────────────────────────────

export const interpretations = sqliteTable('interpretations', {
  id: text('id').primaryKey(),
  signal_id: text('signal_id').references(() => signals.id),
  session_id: text('session_id').references(() => sessions.id),
  conscious_reading: text('conscious_reading').notNull(),
  confidence: real('confidence').notNull(),
  action_taken: text('action_taken').notNull(),
  created_at: integer('created_at').notNull(),
});

// ── Sediment: Marks ──────────────────────────────────────────────

export const sediment_marks = sqliteTable('sediment_marks', {
  id: text('id').primaryKey(),
  session_id: text('session_id').references(() => sessions.id),
  theme: text('theme').notNull(),
  emotional_valence: real('emotional_valence').notNull(),
  depth: integer('depth').notNull().default(0),
  origin: text('origin').notNull(),
  source_signal_id: text('source_signal_id'),
  action_taken: text('action_taken'),
  created_at: integer('created_at').notNull(),
});

// ── Sediment: Grooves ────────────────────────────────────────────

export const sediment_grooves = sqliteTable('sediment_grooves', {
  id: text('id').primaryKey(),
  theme: text('theme').notNull(),
  mark_count: integer('mark_count').notNull(),
  average_valence: real('average_valence').notNull(),
  strength: real('strength').notNull(),
  first_formed: integer('first_formed').notNull(),
  last_deepened: integer('last_deepened').notNull(),
});

// ── Decisions ────────────────────────────────────────────────────

export const decisions = sqliteTable('decisions', {
  id: text('id').primaryKey(),
  session_id: text('session_id').references(() => sessions.id),
  tension: text('tension').notNull(),
  options: text('options').notNull(), // JSON stringified Option[]
  stakes: text('stakes').notNull(), // JSON stringified Stakes
  deadline: text('deadline').notNull(),
  resolved: integer('resolved', { mode: 'boolean' }).notNull().default(false),
  outcome: text('outcome'), // JSON stringified DecisionOutcome
  created_at: integer('created_at').notNull(),
});

// ── Judgments ────────────────────────────────────────────────────

export const judgments = sqliteTable('judgments', {
  id: text('id').primaryKey(),
  session_id: text('session_id').references(() => sessions.id),
  self_judgment: text('self_judgment').notNull(), // JSON
  environment_judgment: text('environment_judgment').notNull(), // JSON
  user_judgment: text('user_judgment').notNull(), // JSON
  created_at: integer('created_at').notNull(),
});

// ── Compass Snapshots ────────────────────────────────────────────

export const compass_snapshots = sqliteTable('compass_snapshots', {
  id: text('id').primaryKey(),
  session_id: text('session_id').references(() => sessions.id),
  direction: text('direction').notNull(),
  magnitude: real('magnitude').notNull(),
  angle: real('angle').notNull(),
  inertia: real('inertia').notNull(),
  coherence: real('coherence').notNull(),
  created_at: integer('created_at').notNull(),
});

// ── Generations ─────────────────────────────────────────────────

export const generations = sqliteTable('generations', {
  id: text('id').primaryKey(),
  parent_id: text('parent_id').references((): any => generations.id),
  number: integer('number').notNull(),
  born_at: integer('born_at').notNull(),
  died_at: integer('died_at'),
  cause_of_death: text('cause_of_death'),
  biological_age_at_death: real('biological_age_at_death'),
  inherited_traits: text('inherited_traits'), // JSON: InheritedSeedState
  mutation_log: text('mutation_log'), // JSON: MutationRecord[]
  created_at: integer('created_at').notNull(),
});

// ── Generation Trait Snapshots ───────────────────────────────────

export const generation_traits = sqliteTable('generation_traits', {
  id: text('id').primaryKey(),
  generation_id: text('generation_id')
    .notNull()
    .references(() => generations.id),
  snapshot_type: text('snapshot_type').notNull(), // 'birth' | 'death'
  compass_state: text('compass_state').notNull(), // JSON: CompassState
  pillar_state: text('pillar_state').notNull(), // JSON: PillarState
  dispositions: text('dispositions').notNull(), // JSON: Disposition[]
  habits: text('habits').notNull(), // JSON: Habit[]
  grooves: text('grooves').notNull(), // JSON: Groove[]
  metrics: text('metrics').notNull(), // JSON: LifecycleMetrics
  created_at: integer('created_at').notNull(),
});

// ── Memory Embeddings ────────────────────────────────────────────

export const memory_embeddings = sqliteTable('memory_embeddings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  timestamp: integer('timestamp')
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  raw_text: text('raw_text').notNull(),
  embedding: blob('embedding', { mode: 'buffer' }).notNull(), // serialized Float32Array
  emotional_valence: real('emotional_valence').notNull().default(0.0),
  access_count: integer('access_count').notNull().default(0),
  last_accessed: integer('last_accessed'),
  generation_id: text('generation_id').references(() => generations.id),
  source_mark_id: text('source_mark_id').references(() => sediment_marks.id),
});

// ── Vitality History ─────────────────────────────────────────────

export const vitality_history = sqliteTable('vitality_history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  timestamp: integer('timestamp')
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  vitality: real('vitality').notNull(),
  h_entropy: real('h_entropy').notNull(),
  novelty: real('novelty').notNull(),
  variance: real('variance').notNull(),
  exploration: real('exploration').notNull(),
  generation_id: text('generation_id').references(() => generations.id),
  cycle_count: integer('cycle_count').notNull().default(0),
});

// ── Interaction Outcomes ─────────────────────────────────────────

export const interaction_outcomes = sqliteTable('interaction_outcomes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  timestamp: integer('timestamp')
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  action_type: text('action_type').notNull(),
  context_embedding: blob('context_embedding', { mode: 'buffer' }), // nullable
  outcome_valence: real('outcome_valence').notNull().default(0.0),
  outcome_magnitude: real('outcome_magnitude').notNull().default(0.0),
  generation: integer('generation').notNull().default(0),
});

// ── Sediment: Dispositions ───────────────────────────────────────

export const sediment_dispositions = sqliteTable('sediment_dispositions', {
  id: text('id').primaryKey(),
  groove_id: text('groove_id').references(() => sediment_grooves.id),
  tendency: text('tendency').notNull(),
  strength: real('strength').notNull(),
  context_sensitivity: text('context_sensitivity').notNull().default('[]'),
  generation_id: text('generation_id').references(() => generations.id),
  created_at: integer('created_at').notNull(),
  updated_at: integer('updated_at').notNull(),
  // T4: vector-inheritance columns
  inherited: integer('inherited').notNull().default(0),
  avg_valence: real('avg_valence').notNull().default(0.0),
  parent_disposition_id: text('parent_disposition_id'),
});

// ── Sediment: Habits ─────────────────────────────────────────────

export const sediment_habits = sqliteTable('sediment_habits', {
  id: text('id').primaryKey(),
  disposition_id: text('disposition_id').references(
    () => sediment_dispositions.id,
  ),
  behavior: text('behavior').notNull(),
  automaticity: real('automaticity').notNull().default(0.0),
  conscious_override_count: integer('conscious_override_count')
    .notNull()
    .default(0),
  last_triggered: integer('last_triggered').notNull(),
  generation_id: text('generation_id').references(() => generations.id),
  created_at: integer('created_at').notNull(),
  updated_at: integer('updated_at').notNull(),
});
