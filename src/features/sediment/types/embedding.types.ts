/**
 * ARIA — Memory embedding types (T-03)
 *
 * Embeddings are the semantic substrate of memory: raw experience encoded as
 * high-dimensional vectors, enabling retrieval by similarity rather than
 * exact match. Three memory levels reflect depth of consolidation.
 *
 * IMPORTANT: zero imports from src/server/ — this file is safe to load from
 * the frontend.
 */

// ─────────────────────────────────────────────
// Providers & levels
// ─────────────────────────────────────────────

/** Which embedding backend produced the vector */
export type EmbeddingProvider = 'ollama' | 'xenova';

/**
 * Consolidation level of a memory:
 * - `surface`  — recent, weakly encoded, subject to decay
 * - `depth`    — repeated or emotionally charged, well-consolidated
 * - `reflex`   — fully automatic, accessed without conscious effort
 */
export type MemoryLevel = 'surface' | 'depth' | 'reflex';

// ─────────────────────────────────────────────
// Core memory record
// ─────────────────────────────────────────────

/**
 * A single embedded memory entry as stored in the database.
 * The `embedding` field is a 32-bit float vector produced by the provider.
 */
export interface MemoryEmbedding {
  /** Unique row identifier */
  id: number;
  /** UTC milliseconds — when the memory was encoded */
  timestamp: number;
  /** Original text that was embedded */
  raw_text: string;
  /** High-dimensional semantic vector */
  embedding: Float32Array;
  /**
   * Emotional charge at encoding time.
   * Range: -1.0 (strongly negative) to 1.0 (strongly positive).
   */
  emotional_valence: number;
  /** How many times this memory has been retrieved */
  access_count: number;
  /** UTC milliseconds — most recent retrieval, or null if never accessed */
  last_accessed: number | null;
  /**
   * FK to generations.id — TEXT UUID. Null when lifecycle is disabled.
   */
  generation_id: string | null;
  /** FK to sediment_marks.id — TEXT UUID. Null for synthetic memories. */
  source_mark_id: string | null;
}

// ─────────────────────────────────────────────
// Retrieval
// ─────────────────────────────────────────────

/** Options for a similarity search over stored memories */
export interface RetrievalOptions {
  /** Maximum number of results to return */
  topK?: number;
  /** Minimum cosine similarity score required (0.0 – 1.0) */
  minScore?: number;
  /** Restrict search to a specific generation; omit to search all */
  generation?: number;
  /** Only consider memories accessed or created within the last N days */
  windowDays?: number;
}

/** A single entry in the retrieval result set */
export interface RetrievalResult {
  /** The matched memory record */
  memory: MemoryEmbedding;
  /** Combined relevance score after applying decay and level weights */
  score: number;
  /** Raw cosine similarity between query vector and memory vector */
  cosine: number;
  /** Temporal decay factor applied to the raw cosine (0.0 – 1.0) */
  decay: number;
  /** Consolidation level assigned at retrieval time */
  level: MemoryLevel;
}
