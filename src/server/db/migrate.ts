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

  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.exec(CREATE_TABLES_SQL);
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
