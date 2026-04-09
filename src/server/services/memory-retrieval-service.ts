/**
 * ARIA — Memory Retrieval Service (T-07)
 *
 * Semantic memory retrieval using cosine similarity over stored embeddings.
 * Applies temporal decay and access-count boost to produce a final relevance
 * score, then classifies each result into a consolidation level.
 *
 * @module memory-retrieval-service
 */

import { desc, gt, and, eq, inArray, sql } from 'drizzle-orm';
import { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '@/server/db/schema';
import { embeddingService, EmbeddingService } from '@/server/services/embedding-service';
import type {
  MemoryEmbedding,
  RetrievalOptions,
  RetrievalResult,
  MemoryLevel,
} from '@/features/sediment/types/embedding.types';

// ── Constants ────────────────────────────────────────────────────

/** Half-life for temporal decay: 30 days in milliseconds */
export const MEMORY_HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000;

/** Logarithmic boost factor applied per access */
export const ACCESS_BOOST_FACTOR = 0.15;

/** Minimum combined score required to include a result */
export const MIN_RETRIEVAL_SCORE = 0.25;

/** Decay threshold above which a memory can be classified as 'surface' */
export const SURFACE_DECAY_THRESHOLD = 0.7;

/** Minimum access count to classify as 'surface' */
export const SURFACE_ACCESS_THRESHOLD = 3;

/** Decay threshold below which a memory can be classified as 'depth' */
export const DEPTH_DECAY_THRESHOLD = 0.3;

/** Minimum access count to classify as 'depth' */
export const DEPTH_ACCESS_THRESHOLD = 10;

/** Maximum rows fetched from the DB before cosine filtering */
export const MAX_CANDIDATES_BEFORE_COSINE = 500;

/** Default number of top results to return */
export const DEFAULT_TOP_K = 5;

/** Default time window for candidate retrieval in days */
export const DEFAULT_WINDOW_DAYS = 7;

// ── Internal types ───────────────────────────────────────────────

/** Raw row returned by loadCandidates — embedding is still a Buffer */
interface RawRow {
  id: number;
  timestamp: number;
  raw_text: string;
  embedding: Buffer;
  emotional_valence: number;
  access_count: number;
  last_accessed: number | null;
  generation_id: string | null;
  source_mark_id: string | null;
}

// ── MemoryRetrievalService ───────────────────────────────────────

export class MemoryRetrievalService {
  constructor(private readonly db: BetterSQLite3Database<typeof schema>) {}

  /**
   * Retrieve the top-K semantically similar memories for a query string.
   * Applies temporal decay and access-count boost before ranking.
   * As a side effect, increments access_count for all returned memories.
   */
  async retrieve(query: string, opts?: RetrievalOptions): Promise<RetrievalResult[]> {
    const topK = opts?.topK ?? DEFAULT_TOP_K;
    const minScore = opts?.minScore ?? MIN_RETRIEVAL_SCORE;
    const windowDays = opts?.windowDays ?? DEFAULT_WINDOW_DAYS;

    // 1. Embed the query
    const queryVec = await embeddingService.embed(query);

    // 2. Load candidate rows from the DB
    const rows = await this.loadCandidates(windowDays, opts?.generation !== undefined ? String(opts.generation) : undefined);

    // 3. Score each candidate
    type Scored = { memory: MemoryEmbedding; score: number; cosine: number; decay: number };
    const scored: Scored[] = [];

    for (const row of rows) {
      const memVec = EmbeddingService.deserializeEmbedding(row.embedding);
      const cosine = this.cosineSimilarity(queryVec, memVec);
      const decay = this.decayScore(row.timestamp);
      const boost = this.accessBoost(row.access_count);
      const score = cosine * decay * boost;

      if (score < minScore) continue;

      const memory: MemoryEmbedding = {
        id: row.id,
        timestamp: row.timestamp,
        raw_text: row.raw_text,
        embedding: memVec,
        emotional_valence: row.emotional_valence,
        access_count: row.access_count,
        last_accessed: row.last_accessed,
        generation_id: row.generation_id,
        source_mark_id: row.source_mark_id,
      };

      scored.push({ memory, score, cosine, decay });
    }

    // 4. Sort descending, take topK
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, topK);

    // 5. Update access stats (side effect)
    this.updateAccessStats(top.map(r => r.memory.id));

    // 6. Build RetrievalResult[]
    return top.map(r => ({
      memory: r.memory,
      score: r.score,
      cosine: r.cosine,
      decay: r.decay,
      level: this.classifyLevel(r.memory) ?? 'surface',
    }));
  }

  /**
   * Classify a memory's consolidation level based on decay and access count.
   * Returns null if the memory doesn't meet either threshold.
   */
  classifyLevel(
    memory: Pick<MemoryEmbedding, 'access_count' | 'timestamp'>,
  ): MemoryLevel | null {
    const decay = this.decayScore(memory.timestamp);

    if (decay > SURFACE_DECAY_THRESHOLD && memory.access_count >= SURFACE_ACCESS_THRESHOLD) {
      return 'surface';
    }

    if (decay < DEPTH_DECAY_THRESHOLD && memory.access_count >= DEPTH_ACCESS_THRESHOLD) {
      return 'depth';
    }

    return null;
  }

  // ── Private ──────────────────────────────────────────────────────

  /**
   * Load up to MAX_CANDIDATES_BEFORE_COSINE rows from memory_embeddings
   * within the given time window, optionally filtered by generation_id.
   */
  private async loadCandidates(windowDays: number, generation?: string): Promise<RawRow[]> {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;

    if (generation !== undefined) {
      return this.db
        .select()
        .from(schema.memory_embeddings)
        .where(
          and(
            gt(schema.memory_embeddings.timestamp, cutoff),
            eq(schema.memory_embeddings.generation_id, generation),
          ),
        )
        .orderBy(desc(schema.memory_embeddings.timestamp))
        .limit(MAX_CANDIDATES_BEFORE_COSINE)
        .all() as unknown as RawRow[];
    }

    return this.db
      .select()
      .from(schema.memory_embeddings)
      .where(gt(schema.memory_embeddings.timestamp, cutoff))
      .orderBy(desc(schema.memory_embeddings.timestamp))
      .limit(MAX_CANDIDATES_BEFORE_COSINE)
      .all() as unknown as RawRow[];
  }

  /**
   * Cosine similarity between two equal-length Float32Arrays.
   * Manual loop is faster than spread for 384-dim vectors.
   */
  private cosineSimilarity(a: Float32Array, b: Float32Array): number {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i]! * b[i]!;
      na += a[i]! * a[i]!;
      nb += b[i]! * b[i]!;
    }
    return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-8);
  }

  /**
   * Exponential temporal decay: 1.0 at encoding time, 0.5 at MEMORY_HALF_LIFE_MS.
   */
  private decayScore(timestampMs: number): number {
    return Math.exp(-Math.LN2 * (Date.now() - timestampMs) / MEMORY_HALF_LIFE_MS);
  }

  /**
   * Logarithmic access boost: 1.0 for never-accessed memories, grows slowly.
   */
  private accessBoost(accessCount: number): number {
    return 1 + Math.log(accessCount + 1) * ACCESS_BOOST_FACTOR;
  }

  /**
   * Increment access_count and update last_accessed for all retrieved memories.
   * Synchronous — better-sqlite3 runs queries synchronously.
   */
  private updateAccessStats(ids: number[]): void {
    if (ids.length === 0) return;

    this.db
      .update(schema.memory_embeddings)
      .set({
        access_count: sql`${schema.memory_embeddings.access_count} + 1`,
        last_accessed: Date.now(),
      })
      .where(inArray(schema.memory_embeddings.id, ids))
      .run();
  }
}

// ── Factory ──────────────────────────────────────────────────────

/**
 * Create a new MemoryRetrievalService bound to the given database instance.
 * Instantiated in consciousness-pipeline rather than as a module singleton
 * because it requires a DB reference.
 */
export function createMemoryRetrievalService(
  db: BetterSQLite3Database<typeof schema>,
): MemoryRetrievalService {
  return new MemoryRetrievalService(db);
}
