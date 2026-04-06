/**
 * ARIA World Builder — IndexedDB Storage Layer
 *
 * Dedicated database for world state persistence: full world snapshots,
 * cycle-by-cycle history, and visitor footprints.
 * Separate from the main aria-db to keep world data isolated and
 * independently versioned.
 */

import { openDB, type IDBPDatabase, type DBSchema } from 'idb';
import type {
  ARIAWorldState,
  Position,
  VisitorFootprint,
  WorldToolCall,
  SubconsciousSignal,
} from '../types/world.types';
import type { GenerationId, Timestamp } from '@/types/common';

// ── Storage-specific Types ──────────────────────────────────────

export interface CycleRecord {
  cycle_number: number;
  generation_id: GenerationId;
  timestamp: Timestamp;
  aria_position: Position;
  tool_calls: WorldToolCall[];
  internal_thought: string;
  pillar_snapshot: Record<string, number>;
  subconscious_signal: SubconsciousSignal | null;
}

export interface WorldExport {
  world_state: ARIAWorldState;
  cycle_history: CycleRecord[];
  visitor_footprints: VisitorFootprint[];
  exported_at: number;
}

// ── IndexedDB Schema ────────────────────────────────────────────

interface WorldDBSchema extends DBSchema {
  world_states: {
    key: string; // GenerationId
    value: ARIAWorldState;
    indexes: {
      'by-generation-number': number;
    };
  };
  cycle_history: {
    key: number; // auto-increment
    value: CycleRecord;
    indexes: {
      'by-generation': string;
      'by-generation-cycle': [string, number];
    };
  };
  visitor_footprints: {
    key: string; // FootprintId
    value: VisitorFootprint;
    indexes: {
      'by-visitor': string;
      'by-position': [number, number];
    };
  };
}

// ── Constants ───────────────────────────────────────────────────

const DB_NAME = 'aria-world-builder';
const DB_VERSION = 1;

// ── Interface ───────────────────────────────────────────────────

export interface WorldStorage {
  init(): Promise<void>;
  close(): void;

  // World State
  saveWorldState(state: ARIAWorldState): Promise<void>;
  loadWorldState(generationId: GenerationId): Promise<ARIAWorldState | null>;
  loadLatestWorldState(): Promise<ARIAWorldState | null>;
  deleteWorldState(generationId: GenerationId): Promise<void>;

  // Cycle History
  saveCycleRecord(record: CycleRecord): Promise<void>;
  getCycleHistory(
    generationId: GenerationId,
    options?: { fromCycle?: number; toCycle?: number; limit?: number },
  ): Promise<CycleRecord[]>;
  getLatestCycle(generationId: GenerationId): Promise<CycleRecord | null>;

  // Visitor Footprints
  saveFootprint(footprint: VisitorFootprint): Promise<void>;
  getFootprintsInArea(center: Position, radius: number): Promise<VisitorFootprint[]>;
  getFootprintsByVisitor(visitorId: string): Promise<VisitorFootprint[]>;

  // Utility
  clearAll(): Promise<void>;
  exportWorldData(generationId: GenerationId): Promise<WorldExport>;
}

// ── Implementation ──────────────────────────────────────────────

class WorldStorageImpl implements WorldStorage {
  private db: IDBPDatabase<WorldDBSchema> | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    this.db = await openDB<WorldDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // world_states — keyed by generation_id
        if (!db.objectStoreNames.contains('world_states')) {
          const worldStore = db.createObjectStore('world_states', {
            keyPath: 'metadata.generation_id',
          });
          worldStore.createIndex('by-generation-number', 'metadata.generation_number');
        }

        // cycle_history — auto-increment key
        if (!db.objectStoreNames.contains('cycle_history')) {
          const cycleStore = db.createObjectStore('cycle_history', {
            autoIncrement: true,
          });
          cycleStore.createIndex('by-generation', 'generation_id');
          cycleStore.createIndex('by-generation-cycle', [
            'generation_id',
            'cycle_number',
          ]);
        }

        // visitor_footprints — keyed by footprint id
        if (!db.objectStoreNames.contains('visitor_footprints')) {
          const footprintStore = db.createObjectStore('visitor_footprints', {
            keyPath: 'id',
          });
          footprintStore.createIndex('by-visitor', 'visitor_id');
          footprintStore.createIndex('by-position', ['position.x', 'position.y']);
        }
      },
    });
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  // ── World State ─────────────────────────────────────────────

  async saveWorldState(state: ARIAWorldState): Promise<void> {
    const db = this.requireDB();
    await db.put('world_states', state);
  }

  async loadWorldState(generationId: GenerationId): Promise<ARIAWorldState | null> {
    const db = this.requireDB();
    const result = await db.get('world_states', generationId);
    return result ?? null;
  }

  /** Load the world state with the highest generation_number. */
  async loadLatestWorldState(): Promise<ARIAWorldState | null> {
    const db = this.requireDB();
    const cursor = await db
      .transaction('world_states', 'readonly')
      .objectStore('world_states')
      .index('by-generation-number')
      .openCursor(null, 'prev');

    return cursor?.value ?? null;
  }

  async deleteWorldState(generationId: GenerationId): Promise<void> {
    const db = this.requireDB();
    await db.delete('world_states', generationId);
  }

  // ── Cycle History ───────────────────────────────────────────

  async saveCycleRecord(record: CycleRecord): Promise<void> {
    const db = this.requireDB();
    await db.add('cycle_history', record);
  }

  async getCycleHistory(
    generationId: GenerationId,
    options: { fromCycle?: number; toCycle?: number; limit?: number } = {},
  ): Promise<CycleRecord[]> {
    const db = this.requireDB();
    const { fromCycle, toCycle, limit } = options;

    // Use compound index for range queries when boundaries are specified
    if (fromCycle !== undefined || toCycle !== undefined) {
      const lower: [string, number] = [generationId, fromCycle ?? 0];
      const upper: [string, number] = [generationId, toCycle ?? Number.MAX_SAFE_INTEGER];
      const range = IDBKeyRange.bound(lower, upper);

      const results = await db.getAllFromIndex(
        'cycle_history',
        'by-generation-cycle',
        range,
      );

      return limit ? results.slice(0, limit) : results;
    }

    // No range — get all cycles for generation
    const results = await db.getAllFromIndex(
      'cycle_history',
      'by-generation',
      generationId,
    );

    return limit ? results.slice(0, limit) : results;
  }

  async getLatestCycle(generationId: GenerationId): Promise<CycleRecord | null> {
    const db = this.requireDB();
    const tx = db.transaction('cycle_history', 'readonly');
    const index = tx.objectStore('cycle_history').index('by-generation-cycle');

    // Open a cursor at the upper bound of this generation's cycles, going backwards
    const upper: [string, number] = [generationId, Number.MAX_SAFE_INTEGER];
    const lower: [string, number] = [generationId, 0];
    const range = IDBKeyRange.bound(lower, upper);
    const cursor = await index.openCursor(range, 'prev');

    return cursor?.value ?? null;
  }

  // ── Visitor Footprints ──────────────────────────────────────

  async saveFootprint(footprint: VisitorFootprint): Promise<void> {
    const db = this.requireDB();
    await db.put('visitor_footprints', footprint);
  }

  /** Full scan + Euclidean distance filter. Adequate for MVP tile counts. */
  async getFootprintsInArea(center: Position, radius: number): Promise<VisitorFootprint[]> {
    const db = this.requireDB();
    const all = await db.getAll('visitor_footprints');
    const r2 = radius * radius;

    return all.filter((fp) => {
      const dx = fp.position.x - center.x;
      const dy = fp.position.y - center.y;
      return dx * dx + dy * dy <= r2;
    });
  }

  async getFootprintsByVisitor(visitorId: string): Promise<VisitorFootprint[]> {
    const db = this.requireDB();
    return db.getAllFromIndex('visitor_footprints', 'by-visitor', visitorId);
  }

  // ── Utility ─────────────────────────────────────────────────

  async clearAll(): Promise<void> {
    const db = this.requireDB();
    const tx = db.transaction(
      ['world_states', 'cycle_history', 'visitor_footprints'],
      'readwrite',
    );
    await Promise.all([
      tx.objectStore('world_states').clear(),
      tx.objectStore('cycle_history').clear(),
      tx.objectStore('visitor_footprints').clear(),
      tx.done,
    ]);
  }

  async exportWorldData(generationId: GenerationId): Promise<WorldExport> {
    const [worldState, cycleHistory, footprints] = await Promise.all([
      this.loadWorldState(generationId),
      this.getCycleHistory(generationId),
      this.getAllFootprintsForGeneration(generationId),
    ]);

    if (!worldState) {
      throw new Error(`No world state found for generation: ${generationId}`);
    }

    return {
      world_state: worldState,
      cycle_history: cycleHistory,
      visitor_footprints: footprints,
      exported_at: Date.now(),
    };
  }

  // ── Internal Helpers ────────────────────────────────────────

  private requireDB(): IDBPDatabase<WorldDBSchema> {
    if (!this.db) {
      throw new Error(
        'WorldStorage not initialized. Call init() before using storage methods.',
      );
    }
    return this.db;
  }

  /**
   * Footprints don't have a generation_id index, so we filter by checking
   * which footprints exist in the world state's visitor_footprints array.
   * Falls back to returning all footprints if the world state has none recorded.
   */
  private async getAllFootprintsForGeneration(
    generationId: GenerationId,
  ): Promise<VisitorFootprint[]> {
    const worldState = await this.loadWorldState(generationId);
    if (!worldState) return [];

    const knownIds = new Set(worldState.visitor_footprints.map((fp) => fp.id));
    if (knownIds.size === 0) return [];

    const all = await this.requireDB().getAll('visitor_footprints');
    return all.filter((fp) => knownIds.has(fp.id));
  }
}

// ── Factory ─────────────────────────────────────────────────────

/** Create a new WorldStorage instance. Call `init()` before use. */
export function createWorldStorage(): WorldStorage {
  return new WorldStorageImpl();
}
