/**
 * ARIA — Simple migration runner
 *
 * Creates all tables from the Drizzle schema using raw SQL.
 * For now this is a "create if not exists" approach.
 * Drizzle Kit migrations can replace this later.
 */

import Database from 'better-sqlite3';
import { resolve } from 'path';

const CREATE_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL,
    compass_state TEXT,
    pillar_state TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id),
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS signals (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id),
    form TEXT NOT NULL,
    content TEXT NOT NULL,
    intensity REAL NOT NULL,
    valence TEXT NOT NULL,
    acknowledged INTEGER NOT NULL DEFAULT 0,
    mark TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS interpretations (
    id TEXT PRIMARY KEY,
    signal_id TEXT REFERENCES signals(id),
    session_id TEXT REFERENCES sessions(id),
    conscious_reading TEXT NOT NULL,
    confidence REAL NOT NULL,
    action_taken TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sediment_marks (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id),
    theme TEXT NOT NULL,
    emotional_valence REAL NOT NULL,
    depth INTEGER NOT NULL DEFAULT 0,
    origin TEXT NOT NULL,
    source_signal_id TEXT,
    action_taken TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sediment_grooves (
    id TEXT PRIMARY KEY,
    theme TEXT NOT NULL,
    mark_count INTEGER NOT NULL,
    average_valence REAL NOT NULL,
    strength REAL NOT NULL,
    first_formed INTEGER NOT NULL,
    last_deepened INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS decisions (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id),
    tension TEXT NOT NULL,
    options TEXT NOT NULL,
    stakes TEXT NOT NULL,
    deadline TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    outcome TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS judgments (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id),
    self_judgment TEXT NOT NULL,
    environment_judgment TEXT NOT NULL,
    user_judgment TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS compass_snapshots (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES sessions(id),
    direction TEXT NOT NULL,
    magnitude REAL NOT NULL,
    angle REAL NOT NULL,
    inertia REAL NOT NULL,
    coherence REAL NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS generations (
    id TEXT PRIMARY KEY,
    parent_id TEXT REFERENCES generations(id),
    number INTEGER NOT NULL,
    born_at INTEGER NOT NULL,
    died_at INTEGER,
    cause_of_death TEXT,
    biological_age_at_death REAL,
    inherited_traits TEXT,
    mutation_log TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS generation_traits (
    id TEXT PRIMARY KEY,
    generation_id TEXT NOT NULL REFERENCES generations(id),
    snapshot_type TEXT NOT NULL,
    compass_state TEXT NOT NULL,
    pillar_state TEXT NOT NULL,
    dispositions TEXT NOT NULL,
    habits TEXT NOT NULL,
    grooves TEXT NOT NULL,
    metrics TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  -- Indexes for common queries
  CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
  CREATE INDEX IF NOT EXISTS idx_signals_session ON signals(session_id);
  CREATE INDEX IF NOT EXISTS idx_signals_acknowledged ON signals(session_id, acknowledged);
  CREATE INDEX IF NOT EXISTS idx_interpretations_signal ON interpretations(signal_id);
  CREATE INDEX IF NOT EXISTS idx_sediment_marks_session ON sediment_marks(session_id);
  CREATE INDEX IF NOT EXISTS idx_sediment_marks_theme ON sediment_marks(theme);
  CREATE INDEX IF NOT EXISTS idx_decisions_session ON decisions(session_id);
  CREATE INDEX IF NOT EXISTS idx_judgments_session ON judgments(session_id);
  CREATE INDEX IF NOT EXISTS idx_compass_snapshots_session ON compass_snapshots(session_id);

  -- Lifecycle indexes
  CREATE INDEX IF NOT EXISTS idx_generation_traits_gen ON generation_traits(generation_id);

  CREATE TABLE IF NOT EXISTS memory_embeddings (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp       INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    raw_text        TEXT NOT NULL,
    embedding       BLOB NOT NULL,
    emotional_valence REAL NOT NULL DEFAULT 0.0,
    access_count    INTEGER NOT NULL DEFAULT 0,
    last_accessed   INTEGER,
    generation_id   TEXT REFERENCES generations(id),
    source_mark_id  TEXT REFERENCES sediment_marks(id)
  );

  CREATE INDEX IF NOT EXISTS idx_memory_embeddings_timestamp
    ON memory_embeddings(timestamp DESC);

  CREATE INDEX IF NOT EXISTS idx_memory_embeddings_generation
    ON memory_embeddings(generation_id);

  CREATE INDEX IF NOT EXISTS idx_memory_embeddings_access
    ON memory_embeddings(access_count DESC);

  CREATE TABLE IF NOT EXISTS sediment_dispositions (
    id                   TEXT PRIMARY KEY,
    groove_id            TEXT REFERENCES sediment_grooves(id),
    tendency             TEXT NOT NULL,
    strength             REAL NOT NULL,
    context_sensitivity  TEXT NOT NULL DEFAULT '[]',
    generation_id        TEXT REFERENCES generations(id),
    created_at           INTEGER NOT NULL,
    updated_at           INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sediment_dispositions_groove
    ON sediment_dispositions(groove_id);

  CREATE INDEX IF NOT EXISTS idx_sediment_dispositions_generation
    ON sediment_dispositions(generation_id);

  CREATE TABLE IF NOT EXISTS sediment_habits (
    id                      TEXT PRIMARY KEY,
    disposition_id          TEXT REFERENCES sediment_dispositions(id),
    behavior                TEXT NOT NULL,
    automaticity            REAL NOT NULL DEFAULT 0.0,
    conscious_override_count INTEGER NOT NULL DEFAULT 0,
    last_triggered          INTEGER NOT NULL,
    generation_id           TEXT REFERENCES generations(id),
    created_at              INTEGER NOT NULL,
    updated_at              INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sediment_habits_disposition
    ON sediment_habits(disposition_id);

  CREATE INDEX IF NOT EXISTS idx_sediment_habits_generation
    ON sediment_habits(generation_id);

  CREATE TABLE IF NOT EXISTS vitality_history (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp     INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    vitality      REAL NOT NULL,
    h_entropy     REAL NOT NULL,
    novelty       REAL NOT NULL,
    variance      REAL NOT NULL,
    exploration   REAL NOT NULL,
    generation_id TEXT REFERENCES generations(id),
    cycle_count   INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_vitality_history_timestamp
    ON vitality_history(timestamp DESC);

  CREATE INDEX IF NOT EXISTS idx_vitality_history_generation
    ON vitality_history(generation_id);

  CREATE TABLE IF NOT EXISTS interaction_outcomes (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp         INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
    action_type       TEXT NOT NULL,
    context_embedding BLOB,
    outcome_valence   REAL NOT NULL DEFAULT 0.0,
    outcome_magnitude REAL NOT NULL DEFAULT 0.0,
    generation        INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX IF NOT EXISTS idx_interaction_outcomes_timestamp
    ON interaction_outcomes(timestamp DESC);

  CREATE INDEX IF NOT EXISTS idx_interaction_outcomes_action
    ON interaction_outcomes(action_type);
`;

/**
 * Run migrations — creates all tables if they don't exist.
 * Uses the same database path logic as the main db module.
 */
export function runMigrations(dbPath?: string): void {
  const resolvedPath =
    dbPath ??
    process.env['DATABASE_PATH'] ??
    resolve(process.cwd(), 'aria.sqlite');

  const db = new Database(resolvedPath);

  // Safe ALTER TABLE statements for lifecycle columns on existing tables.
  // SQLite throws if the column already exists — safe to ignore.
  const ALTER_STATEMENTS = [
    'ALTER TABLE sessions ADD COLUMN generation_id TEXT REFERENCES generations(id)',
    'ALTER TABLE sediment_grooves ADD COLUMN generation_id TEXT REFERENCES generations(id)',
  ];

  const ALTER_INDEXES = [
    'CREATE INDEX IF NOT EXISTS idx_sessions_generation ON sessions(generation_id)',
    'CREATE INDEX IF NOT EXISTS idx_grooves_generation ON sediment_grooves(generation_id)',
  ];

  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.exec(CREATE_TABLES_SQL);

    // Add lifecycle columns to existing tables (idempotent)
    for (const stmt of ALTER_STATEMENTS) {
      try {
        db.exec(stmt);
      } catch (e: any) {
        if (!e.message.includes('duplicate column')) throw e;
      }
    }

    // T4: Add vector-inheritance columns to sediment_dispositions (idempotent)
    const T4_ALTER_STATEMENTS = [
      'ALTER TABLE sediment_dispositions ADD COLUMN inherited INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE sediment_dispositions ADD COLUMN avg_valence REAL NOT NULL DEFAULT 0.0',
      'ALTER TABLE sediment_dispositions ADD COLUMN parent_disposition_id TEXT',
    ];

    for (const stmt of T4_ALTER_STATEMENTS) {
      try {
        db.exec(stmt);
      } catch (e: any) {
        if (!e.message.includes('duplicate column')) throw e;
      }
    }

    // Add indexes for lifecycle columns
    for (const stmt of ALTER_INDEXES) {
      db.exec(stmt);
    }

    console.log('[ARIA] Migrations complete — all tables ready.');
  } finally {
    db.close();
  }
}

// Allow running as a standalone script
if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].includes('migrate')
) {
  runMigrations();
}
