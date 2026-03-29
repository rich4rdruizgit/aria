import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { initDB, getStore, setStore, clearStore, resetDB } from '@/shared/persistence/idb';

describe('IndexedDB wrapper', () => {
  beforeEach(() => {
    resetDB();
  });

  it('initDB() returns a database instance', async () => {
    const db = await initDB();
    expect(db).toBeDefined();
    expect(db.name).toBe('aria-db');
  });

  it('initDB() returns same instance on repeated calls', async () => {
    const db1 = await initDB();
    const db2 = await initDB();
    expect(db1).toBe(db2);
  });

  it('setStore() and getStore() round-trip data', async () => {
    const testData = { direction: 'curiosity', magnitude: 0.8 };
    await setStore('compass', testData);

    const retrieved = await getStore<typeof testData>('compass');
    expect(retrieved).toEqual(testData);
  });

  it('getStore() returns undefined for missing key', async () => {
    const result = await getStore('signals', 'nonexistent');
    expect(result).toBeUndefined();
  });

  it('clearStore() removes all data from a store', async () => {
    await setStore('environment', { presence: 'active' });
    await clearStore('environment');

    const result = await getStore('environment');
    expect(result).toBeUndefined();
  });

  it('stores are independent', async () => {
    await setStore('compass', { angle: 45 });
    await setStore('sediment', { depth: 3 });

    await clearStore('compass');

    const compass = await getStore('compass');
    const sediment = await getStore<{ depth: number }>('sediment');

    expect(compass).toBeUndefined();
    expect(sediment).toEqual({ depth: 3 });
  });

  it('setStore() overwrites existing data at same key', async () => {
    await setStore('sessions', { count: 1 });
    await setStore('sessions', { count: 2 });

    const result = await getStore<{ count: number }>('sessions');
    expect(result).toEqual({ count: 2 });
  });
});
