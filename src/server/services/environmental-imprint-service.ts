/**
 * ARIA — Environmental Imprint Service (T3)
 *
 * Feedback pipeline: world → memory.
 * Every IMPRINT_EVERY_N_CYCLES cycles, computes a weighted average of
 * the environmental embeddings of tiles where ARIA has been present
 * and injects it as a synthetic memory into memory_embeddings.
 *
 * This causes the agent's semantic memory space to be shaped by the
 * physical environment it inhabits — sustained exposure to a biome,
 * structure, or artefact becomes part of its implicit memory.
 *
 * @module environmental-imprint-service
 */

import { getDB } from '@/server/db/index';
import * as schema from '@/server/db/schema';
import { embeddingService, EmbeddingService, EMBEDDING_DIM } from '@/server/services/embedding-service';
import type { ARIAWorldState, Tile, Position, BiomeType } from '@/features/world-builder/types/world.types';

// ── Constants ─────────────────────────────────────────────────────

/** How many heartbeat cycles between imprints. */
export const IMPRINT_EVERY_N_CYCLES = 10;

/** How many positions from the position history to consider. */
export const IMPRINT_HISTORY_WINDOW = 20;

// ── Data Contracts ────────────────────────────────────────────────

/** A single tile exposure record used to compute the exposure vector. */
export interface TileExposureRecord {
  position: Position;
  tile: Tile;
  /** Biome type at this position, if determinable. */
  biomeType: BiomeType | null;
  /** Duration weight: how many cycles ARIA spent at this position. */
  weight: number;
}

/** Result returned by imprint(). */
export interface EnvironmentalImprintResult {
  /** Whether an imprint was inserted this call. */
  imprinted: boolean;
  /** The raw_text that was embedded, if imprint occurred. */
  rawText?: string;
  /** Emotional valence assigned to the imprint, if imprint occurred. */
  emotionalValence?: number;
}

/** Configuration for the imprint service (injectable for tests). */
export interface ImprintConfig {
  imprintEveryNCycles?: number;
  historyWindow?: number;
}

// ── Helpers ───────────────────────────────────────────────────────

/**
 * Find the dominant biome type for a position by checking which
 * biome center is closest within its radius.
 */
function getBiomeForPosition(state: ARIAWorldState, pos: Position): BiomeType | null {
  let closest: BiomeType | null = null;
  let minDist = Infinity;

  for (const biome of state.terrain.biomes) {
    const dx = pos.x - biome.center.x;
    const dy = pos.y - biome.center.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist <= biome.radius && dist < minDist) {
      minDist = dist;
      closest = biome.type;
    }
  }

  return closest;
}

/**
 * Convert a tile + context into a descriptive natural-language string
 * for embedding. Uses biome, terrain, decay, fertility, structures and
 * artifacts to produce a semantically rich description.
 */
export function describeTile(
  tile: Tile,
  biomeType: BiomeType | null,
  state: ARIAWorldState,
  pos: Position,
): string {
  const parts: string[] = [];

  if (biomeType) {
    parts.push(`biome:${biomeType}`);
  }

  parts.push(`terrain:${tile.terrain}`);

  if (tile.elevation > 2) {
    parts.push('high elevation');
  } else if (tile.elevation < 0) {
    parts.push('submerged');
  }

  if (tile.fertility > 0.6) {
    parts.push('fertile land');
  }

  if (tile.decay > 0.6) {
    parts.push('heavily decayed');
  } else if (tile.decay > 0.3) {
    parts.push('partially decayed');
  }

  if (tile.inherited) {
    parts.push('ancient inherited ground');
  }

  if (tile.structure_id) {
    const structure = state.structures.find((s) => s.id === tile.structure_id);
    if (structure) {
      parts.push(`structure:${structure.type}`);
      if (structure.declared_purpose) {
        parts.push(`purpose:"${structure.declared_purpose}"`);
      }
      if (structure.is_ruin) {
        parts.push('ruined structure');
      }
    }
  }

  if (tile.artifact_id) {
    const artifact = state.artifacts.find((a) => a.id === tile.artifact_id);
    if (artifact) {
      parts.push(`artifact:"${artifact.name}"`);
      parts.push(`artifact_signal:${artifact.content.signal_form}`);
    }
  }

  // Check for inscriptions at this position
  const inscription = state.inscriptions.find(
    (i) => i.position.x === pos.x && i.position.y === pos.y && i.legibility > 0.3,
  );
  if (inscription) {
    parts.push(`inscription on ${inscription.surface}`);
  }

  return parts.join(', ');
}

/**
 * Compute a weighted mean of a set of Float32Array embeddings.
 * Returns a normalized Float32Array of length EMBEDDING_DIM.
 */
export function computeExposureVector(
  embeddings: Float32Array[],
  weights: number[],
): Float32Array {
  if (embeddings.length === 0) {
    return new Float32Array(EMBEDDING_DIM);
  }

  const result = new Float32Array(EMBEDDING_DIM);
  let totalWeight = 0;

  for (let i = 0; i < embeddings.length; i++) {
    const w = weights[i] ?? 1;
    const emb = embeddings[i];
    if (!emb) continue;
    totalWeight += w;
    for (let d = 0; d < EMBEDDING_DIM; d++) {
      result[d] += (emb[d] ?? 0) * w;
    }
  }

  if (totalWeight > 0) {
    for (let d = 0; d < EMBEDDING_DIM; d++) {
      result[d] /= totalWeight;
    }
  }

  // L2-normalize so the vector sits on the unit sphere (consistent with
  // embeddings produced by all-MiniLM-L6-v2).
  let norm = 0;
  for (let d = 0; d < EMBEDDING_DIM; d++) {
    norm += result[d] * result[d];
  }
  norm = Math.sqrt(norm);
  if (norm > 1e-8) {
    for (let d = 0; d < EMBEDDING_DIM; d++) {
      result[d] /= norm;
    }
  }

  return result;
}

/**
 * Map a pillar-derived energy value (0–1) to an emotional valence (-1 to 1).
 * High energy → positive valence; low energy → negative valence.
 * Midpoint (0.5) → neutral (0.0).
 */
export function mapEnergyToValence(energy: number): number {
  return Math.max(-1, Math.min(1, (energy - 0.5) * 2));
}

/**
 * Build a human-readable description of an exposure window
 * for use as the raw_text of the synthetic memory.
 */
function buildRawText(exposureRecords: TileExposureRecord[]): string {
  const biomeCounts = new Map<string, number>();
  const terrainCounts = new Map<string, number>();
  let structureCount = 0;
  let artifactCount = 0;

  for (const rec of exposureRecords) {
    const bt = rec.biomeType ?? 'unknown';
    biomeCounts.set(bt, (biomeCounts.get(bt) ?? 0) + rec.weight);
    terrainCounts.set(rec.tile.terrain, (terrainCounts.get(rec.tile.terrain) ?? 0) + rec.weight);
    if (rec.tile.structure_id) structureCount++;
    if (rec.tile.artifact_id) artifactCount++;
  }

  const dominantBiome = [...biomeCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'unknown';
  const dominantTerrain = [...terrainCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'unknown';

  const structurePart = structureCount > 0 ? `, near ${structureCount} structure(s)` : '';
  const artifactPart = artifactCount > 0 ? `, ${artifactCount} artifact(s) present` : '';

  return `[ENV] Sustained exposure: biome ${dominantBiome}, terrain ${dominantTerrain}${structurePart}${artifactPart}`;
}

// ── EnvironmentalImprintService ───────────────────────────────────

export class EnvironmentalImprintService {
  private readonly imprintEveryNCycles: number;
  private readonly historyWindow: number;

  constructor(config: ImprintConfig = {}) {
    this.imprintEveryNCycles = config.imprintEveryNCycles ?? IMPRINT_EVERY_N_CYCLES;
    this.historyWindow = config.historyWindow ?? IMPRINT_HISTORY_WINDOW;
  }

  /**
   * Determine whether an imprint should fire on this cycle.
   */
  shouldImprint(cycleNumber: number): boolean {
    return cycleNumber > 0 && cycleNumber % this.imprintEveryNCycles === 0;
  }

  /**
   * Compute the environmental embedding for a single tile.
   * Converts tile state to descriptive text and embeds it.
   */
  async computeTileEmbedding(
    tile: Tile,
    biomeType: BiomeType | null,
    state: ARIAWorldState,
    pos: Position,
  ): Promise<Float32Array> {
    const text = describeTile(tile, biomeType, state, pos);
    return embeddingService.embed(text);
  }

  /**
   * Build exposure records from the position history window.
   * Deduplicates positions and accumulates weights for repeated visits.
   */
  buildExposureRecords(
    state: ARIAWorldState,
    positionHistory: Position[],
  ): TileExposureRecord[] {
    const window = positionHistory.slice(-this.historyWindow);
    const { width, height } = state.terrain;

    // Aggregate weight per unique position
    const weightMap = new Map<string, { pos: Position; weight: number }>();
    for (const pos of window) {
      if (pos.x < 0 || pos.x >= width || pos.y < 0 || pos.y >= height) continue;
      const key = `${pos.x},${pos.y}`;
      const existing = weightMap.get(key);
      if (existing) {
        existing.weight++;
      } else {
        weightMap.set(key, { pos: { ...pos }, weight: 1 });
      }
    }

    const records: TileExposureRecord[] = [];
    for (const { pos, weight } of weightMap.values()) {
      const tile = state.terrain.tiles[pos.y]![pos.x]!;
      const biomeType = getBiomeForPosition(state, pos);
      records.push({ position: pos, tile, biomeType, weight });
    }

    return records;
  }

  /**
   * Main entry point. Called from WorldOrchestrator every N cycles.
   *
   * @param worldState  Current ARIAWorldState
   * @param positionHistory  Ring buffer of recent ARIA positions (maintained by caller)
   * @param currentEnergy   A 0–1 energy proxy (e.g. average pillar value)
   * @param cycleNumber     Current cycle number (used to decide whether to fire)
   */
  async imprint(
    worldState: ARIAWorldState,
    positionHistory: Position[],
    currentEnergy: number,
    cycleNumber: number,
  ): Promise<EnvironmentalImprintResult> {
    if (!this.shouldImprint(cycleNumber)) {
      return { imprinted: false };
    }

    const records = this.buildExposureRecords(worldState, positionHistory);
    if (records.length === 0) {
      return { imprinted: false };
    }

    // Compute per-tile embeddings in parallel
    const tileEmbeddings = await Promise.all(
      records.map((rec) =>
        this.computeTileEmbedding(rec.tile, rec.biomeType, worldState, rec.position),
      ),
    );

    const weights = records.map((rec) => rec.weight);
    const exposureVec = computeExposureVector(tileEmbeddings, weights);
    const emotionalValence = mapEnergyToValence(currentEnergy);
    const rawText = buildRawText(records);

    // Persist to memory_embeddings
    const blob = EmbeddingService.serializeEmbedding(exposureVec);
    getDB()
      .insert(schema.memory_embeddings)
      .values({
        raw_text: rawText,
        embedding: blob,
        emotional_valence: emotionalValence,
        generation_id: null, // World generation IDs are not in the generations table
        source_mark_id: null,
      })
      .run();

    return { imprinted: true, rawText, emotionalValence };
  }
}

// ── Module-level singleton ────────────────────────────────────────

export const environmentalImprintService = new EnvironmentalImprintService();
