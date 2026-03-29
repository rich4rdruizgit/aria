/**
 * ARIA — IndexedDB persistence wrapper
 *
 * Uses the `idb` library for a promise-based IndexedDB API.
 * Schema v1 stores: signals, sediment, compass, environment, sessions.
 */

import { openDB, type IDBPDatabase, type DBSchema } from 'idb';

const DB_NAME = 'aria-db';
const DB_VERSION = 1;

export interface AriaDBSchema extends DBSchema {
  signals: { key: string; value: unknown };
  sediment: { key: string; value: unknown };
  compass: { key: string; value: unknown };
  environment: { key: string; value: unknown };
  sessions: { key: string; value: unknown };
}

export type AriaStoreName = keyof AriaDBSchema;

let dbPromise: Promise<IDBPDatabase<AriaDBSchema>> | null = null;

export function initDB(): Promise<IDBPDatabase<AriaDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<AriaDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const stores = ['signals', 'sediment', 'compass', 'environment', 'sessions'] as const;
        for (const store of stores) {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store);
          }
        }
      },
    });
  }
  return dbPromise;
}

export async function getStore<T>(storeName: AriaStoreName, key = 'state'): Promise<T | undefined> {
  const db = await initDB();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (db as any).get(storeName, key) as Promise<T | undefined>;
}

export async function setStore<T>(storeName: AriaStoreName, value: T, key = 'state'): Promise<void> {
  const db = await initDB();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db as any).put(storeName, value, key);
}

export async function clearStore(storeName: AriaStoreName): Promise<void> {
  const db = await initDB();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db as any).clear(storeName);
}

/** Reset the cached DB promise — useful for testing */
export function resetDB(): void {
  dbPromise = null;
}
