/**
 * ARIA — Embedding Service + Queue
 *
 * Provider detection: Ollama (primary) → Xenova/all-MiniLM-L6-v2 (fallback).
 * Both providers use the same model base — embeddings are comparable across providers.
 *
 * EmbeddingQueue: async in-process queue backed by setImmediate.
 * enqueue() is synchronous and never blocks the pipeline response path.
 *
 * @module embedding-service
 */

import { getDB } from '@/server/db/index';
import * as schema from '@/server/db/schema';
import type { EmbeddingProvider } from '@/features/sediment/types/embedding.types';

// ── Constants ────────────────────────────────────────────────────

/** Dimensionality of all-MiniLM-L6-v2 embeddings. */
export const EMBEDDING_DIM = 384;

const OLLAMA_BASE_URL =
  process.env['OLLAMA_BASE_URL'] ?? 'http://localhost:11434';

const OLLAMA_EMBED_MODEL =
  process.env['OLLAMA_EMBED_MODEL'] ?? 'all-minilm';

// ── EmbeddingService ─────────────────────────────────────────────

export class EmbeddingService {
  /** Cached result of the Ollama availability ping. null = not yet checked. */
  private ollamaAvailable: boolean | null = null;

  /** Lazily loaded Xenova pipeline instance. */
  private xenovaPipeline: any = null;

  /** Which provider was last used to produce an embedding. */
  private _activeProvider: EmbeddingProvider | null = null;

  /**
   * Embed the given text into a 384-dim Float32Array.
   * Tries Ollama first; falls back to Xenova if Ollama is unavailable.
   */
  async embed(text: string): Promise<Float32Array> {
    if (await this.isOllamaAvailable()) {
      return this.embedWithOllama(text);
    }
    return this.embedWithXenova(text);
  }

  /**
   * Check whether Ollama is reachable at OLLAMA_BASE_URL.
   * Result is cached after the first call — only one ping per process lifetime.
   */
  async isOllamaAvailable(): Promise<boolean> {
    if (this.ollamaAvailable !== null) return this.ollamaAvailable;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      this.ollamaAvailable = res.ok;
    } catch {
      this.ollamaAvailable = false;
    }

    return this.ollamaAvailable;
  }

  /** Returns the provider used in the last successful embed() call, or null. */
  getActiveProvider(): EmbeddingProvider | null {
    return this._activeProvider;
  }

  // ── Private — provider implementations ──────────────────────────

  private async embedWithOllama(text: string): Promise<Float32Array> {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: OLLAMA_EMBED_MODEL, prompt: text }),
    });

    if (!res.ok) {
      throw new Error(
        `[ARIA] Ollama embeddings error (${res.status}): ${await res.text()}`,
      );
    }

    const data = (await res.json()) as { embedding: number[] };
    const embedding = new Float32Array(data.embedding);

    if (embedding.length !== EMBEDDING_DIM) {
      throw new Error(
        `[ARIA] Ollama embedding dimension mismatch: expected ${EMBEDDING_DIM}, got ${embedding.length}`,
      );
    }

    this._activeProvider = 'ollama';
    return embedding;
  }

  private async embedWithXenova(text: string): Promise<Float32Array> {
    const pipe = await this.getXenovaPipeline();
    const output = await pipe(text, { pooling: 'mean', normalize: true });

    // Xenova returns a Tensor — extract the underlying Float32Array data
    const raw: Float32Array = output.data as Float32Array;

    if (raw.length !== EMBEDDING_DIM) {
      throw new Error(
        `[ARIA] Xenova embedding dimension mismatch: expected ${EMBEDDING_DIM}, got ${raw.length}`,
      );
    }

    this._activeProvider = 'xenova';
    return raw;
  }

  private async getXenovaPipeline(): Promise<any> {
    if (!this.xenovaPipeline) {
      const { pipeline } = await import('@xenova/transformers');
      this.xenovaPipeline = await pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2',
      );
    }
    return this.xenovaPipeline;
  }

  // ── Serialization helpers ────────────────────────────────────────

  /**
   * Serialize a Float32Array to a Buffer suitable for SQLite BLOB storage.
   * 384 dims × 4 bytes = 1536 bytes per embedding.
   */
  static serializeEmbedding(v: Float32Array): Buffer {
    return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  }

  /**
   * Deserialize a SQLite BLOB Buffer back into a Float32Array.
   */
  static deserializeEmbedding(blob: Buffer): Float32Array {
    return new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
  }
}

// ── Module-level singleton ───────────────────────────────────────

export const embeddingService = new EmbeddingService();

// ── EmbeddingQueue ───────────────────────────────────────────────

interface QueueItem {
  rawText: string;
  emotionalValence: number;
  generationId: string | null;
  sourceMarkId: string | null;
}

export class EmbeddingQueue {
  private queue: QueueItem[] = [];
  private processing = false;

  /**
   * Add an item to the queue.
   * Synchronous — never blocks. Kicks off processing via setImmediate if idle.
   */
  enqueue(item: QueueItem): void {
    this.queue.push(item);
    if (!this.processing) {
      setImmediate(() => this.processNext());
    }
  }

  /** Number of items waiting to be processed. */
  get pendingCount(): number {
    return this.queue.length;
  }

  // ── Private ──────────────────────────────────────────────────────

  private async processNext(): Promise<void> {
    if (this.queue.length === 0) {
      this.processing = false;
      return;
    }

    this.processing = true;
    const item = this.queue.shift()!;

    try {
      await this.process(item);
    } catch (e) {
      console.error('[ARIA] EmbeddingQueue error:', e);
    }

    setImmediate(() => this.processNext());
  }

  private async process(item: QueueItem): Promise<void> {
    const embedding = await embeddingService.embed(item.rawText);
    const blob = EmbeddingService.serializeEmbedding(embedding);

    getDB()
      .insert(schema.memory_embeddings)
      .values({
        raw_text: item.rawText,
        embedding: blob,
        emotional_valence: item.emotionalValence,
        generation_id: item.generationId,
        source_mark_id: item.sourceMarkId,
      })
      .run();
  }
}

// ── Module-level singleton ───────────────────────────────────────

export const embeddingQueue = new EmbeddingQueue();
