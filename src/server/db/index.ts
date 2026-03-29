/**
 * ARIA — Database connection
 *
 * Creates a better-sqlite3 instance and wraps it with Drizzle ORM.
 * Database file defaults to `aria.sqlite` in the project root,
 * overridable via DATABASE_PATH env variable.
 */

import Database from 'better-sqlite3';
import { drizzle, BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { resolve } from 'path';
import * as schema from './schema';

let sqlite: Database.Database | null = null;
let _db: BetterSQLite3Database<typeof schema> | null = null;

function getDatabasePath(): string {
  return process.env['DATABASE_PATH'] ?? resolve(process.cwd(), 'aria.sqlite');
}

/**
 * Initialize the database connection.
 * Safe to call multiple times — returns existing instance if already initialized.
 */
export function initDB(): BetterSQLite3Database<typeof schema> {
  if (_db) return _db;

  const dbPath = getDatabasePath();
  sqlite = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  _db = drizzle(sqlite, { schema });

  console.log(`[ARIA] Database initialized at ${dbPath}`);
  return _db;
}

/**
 * Get the current database instance.
 * Throws if initDB() hasn't been called yet.
 */
export function getDB(): BetterSQLite3Database<typeof schema> {
  if (!_db) {
    throw new Error('[ARIA] Database not initialized. Call initDB() first.');
  }
  return _db;
}

/**
 * Close the database connection gracefully.
 */
export function closeDB(): void {
  if (sqlite) {
    sqlite.close();
    sqlite = null;
    _db = null;
    console.log('[ARIA] Database connection closed.');
  }
}

export { schema };
