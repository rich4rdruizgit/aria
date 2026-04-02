/**
 * ARIA World Builder — Procedural World Generator
 *
 * Deterministic world generation from a seed number.
 * Terrain, biomes, and full world state initialization
 * for new and inherited generations.
 */

import type { GenerationId, Timestamp } from '@/types/common';
import { createId, createTimestamp } from '@/types/common';
import type { DeathCause } from '@/features/lifecycle/types/lifecycle.types';
import type {
  ARIAWorldState,
  Artifact,
  Atmosphere,
  Biome,
  BiomeId,
  BiomeType,
  Echo,
  EchoId,
  Inscription,
  Position,
  Structure,
  Tile,
  TerrainGrid,
  TerrainType,
  WorldMetadata,
} from '../types/world.types';

// ── PRNG — Mulberry32 ──────────────────────────────────────────

type PRNG = () => number;

function mulberry32(seed: number): PRNG {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 2D Value Noise with Smooth Interpolation ────────────────────

function createNoiseGenerator(seed: number) {
  const rng = mulberry32(seed);
  const GRID = 256;
  const perm = new Uint8Array(GRID * 2);
  const gradients = new Float64Array(GRID * 2);

  // Build permutation table and gradient values
  for (let i = 0; i < GRID; i++) {
    perm[i] = i;
    gradients[i * 2] = rng() * 2 - 1;
    gradients[i * 2 + 1] = rng() * 2 - 1;
  }
  // Fisher-Yates shuffle
  for (let i = GRID - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  // Duplicate for overflow
  for (let i = 0; i < GRID; i++) {
    perm[GRID + i] = perm[i];
  }

  function fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function lerp(a: number, b: number, t: number): number {
    return a + t * (b - a);
  }

  function dotGrad(hash: number, x: number, y: number): number {
    const idx = (hash & 0xff) * 2;
    return gradients[idx] * x + gradients[idx + 1] * y;
  }

  /**
   * Sample 2D noise at (x, y). Returns value in [0, 1].
   */
  function noise2d(x: number, y: number): number {
    const xi = Math.floor(x) & 0xff;
    const yi = Math.floor(y) & 0xff;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    const u = fade(xf);
    const v = fade(yf);

    const aa = perm[perm[xi] + yi];
    const ab = perm[perm[xi] + yi + 1];
    const ba = perm[perm[xi + 1] + yi];
    const bb = perm[perm[xi + 1] + yi + 1];

    const x1 = lerp(dotGrad(aa, xf, yf), dotGrad(ba, xf - 1, yf), u);
    const x2 = lerp(dotGrad(ab, xf, yf - 1), dotGrad(bb, xf - 1, yf - 1), u);

    // Normalize from [-1, 1] to [0, 1]
    return (lerp(x1, x2, v) + 1) / 2;
  }

  /**
   * Multi-octave noise for richer terrain.
   */
  function fbm(x: number, y: number, octaves: number, frequency: number): number {
    let value = 0;
    let amplitude = 1;
    let totalAmplitude = 0;
    let freq = frequency;

    for (let i = 0; i < octaves; i++) {
      value += amplitude * noise2d(x * freq, y * freq);
      totalAmplitude += amplitude;
      amplitude *= 0.5;
      freq *= 2;
    }

    return value / totalAmplitude;
  }

  return { noise2d, fbm };
}

// ── Terrain Type Classification ─────────────────────────────────

function classifyTerrain(elevation: number, moisture: number, magic: number): TerrainType {
  // Magic overrides first
  if (magic > 0.8) return 'crystal';
  if (magic < 0.1 && elevation > 0.5) return 'void';

  // Elevation-based classification
  if (elevation < 0.2) return 'deep_water';
  if (elevation < 0.3) return 'water';
  if (elevation < 0.4 && moisture > 0.6) return 'marsh';
  if (elevation < 0.4) return 'sand';

  if (elevation < 0.6) {
    if (moisture > 0.7) return 'moss';
    if (moisture > 0.5) return 'grass';
    if (moisture < 0.3) return 'sand';
    return 'earth';
  }

  if (elevation < 0.8) return 'stone';

  // elevation >= 0.8 — high peaks
  return 'stone';
}

function elevationToInt(elevation: number): number {
  // Map [0, 1] noise to [-3, 5] integer elevation
  return Math.round(elevation * 8 - 3);
}

// ── Terrain Generation ──────────────────────────────────────────

/** Generates a procedural terrain grid from a seed. */
function generateTerrain(seed: number, width: number, height: number): TerrainGrid {
  const elevNoise = createNoiseGenerator(seed);
  const moistNoise = createNoiseGenerator(seed + 1337);
  const magicNoise = createNoiseGenerator(seed + 42069);

  const tiles: Tile[][] = [];

  for (let y = 0; y < height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < width; x++) {
      const elevation = elevNoise.fbm(x, y, 4, 0.05);
      const moisture = moistNoise.fbm(x, y, 3, 0.08);
      const magic = magicNoise.fbm(x, y, 2, 0.15);

      const terrain = classifyTerrain(elevation, moisture, magic);

      row.push({
        terrain,
        elevation: elevationToInt(elevation),
        fertility: terrain === 'deep_water' || terrain === 'water' || terrain === 'void'
          ? 0
          : Math.min(1, moisture * 0.8 + (terrain === 'grass' || terrain === 'moss' ? 0.2 : 0)),
        decay: 0,
        inherited: false,
        last_modified_cycle: 0,
        structure_id: null,
        artifact_id: null,
      });
    }
    tiles.push(row);
  }

  const grid: TerrainGrid = { width, height, tiles, biomes: [] };
  grid.biomes = assignBiomes(grid);

  return grid;
}

// ── Biome Assignment (Flood-Fill Clustering) ─────────────────────

function terrainToBiomeType(terrain: TerrainType): BiomeType {
  const mapping: Record<TerrainType, BiomeType> = {
    void: 'void_zone',
    earth: 'plains',
    grass: 'plains',
    stone: 'highlands',
    sand: 'desert',
    water: 'wetland',
    deep_water: 'wetland',
    marsh: 'wetland',
    crystal: 'crystal_field',
    ash: 'ashlands',
    moss: 'forest',
    ruin_floor: 'ruins',
  };
  return mapping[terrain];
}

function biomeTypeName(type: BiomeType, center: Position): string {
  const quadrant =
    center.x < 32
      ? center.y < 32 ? 'Northern' : 'Southern'
      : center.y < 32 ? 'Eastern' : 'Western';

  const names: Record<BiomeType, string> = {
    plains: 'Plains',
    forest: 'Forest',
    desert: 'Desert',
    wetland: 'Wetlands',
    highlands: 'Highlands',
    ruins: 'Ruins',
    crystal_field: 'Crystal Field',
    ashlands: 'Ashlands',
    garden: 'Garden',
    void_zone: 'Void Zone',
  };

  return `${quadrant} ${names[type]}`;
}

/** Groups adjacent tiles of similar terrain into biomes via flood-fill. */
function assignBiomes(grid: TerrainGrid): Biome[] {
  const { width, height, tiles } = grid;
  const visited = Array.from({ length: height }, () => new Uint8Array(width));
  const biomes: Biome[] = [];
  let biomeCounter = 0;

  // Terrain types that cluster into the same biome
  function areSimilar(a: TerrainType, b: TerrainType): boolean {
    return terrainToBiomeType(a) === terrainToBiomeType(b);
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (visited[y][x]) continue;

      const baseTerrain = tiles[y][x].terrain;
      const positions: Position[] = [];
      const queue: Position[] = [{ x, y }];
      visited[y][x] = 1;

      // BFS flood-fill
      while (queue.length > 0) {
        const pos = queue.shift()!;
        positions.push(pos);

        const neighbors: Position[] = [
          { x: pos.x - 1, y: pos.y },
          { x: pos.x + 1, y: pos.y },
          { x: pos.x, y: pos.y - 1 },
          { x: pos.x, y: pos.y + 1 },
        ];

        for (const n of neighbors) {
          if (
            n.x >= 0 && n.x < width &&
            n.y >= 0 && n.y < height &&
            !visited[n.y][n.x] &&
            areSimilar(tiles[n.y][n.x].terrain, baseTerrain)
          ) {
            visited[n.y][n.x] = 1;
            queue.push(n);
          }
        }
      }

      // Only register biomes with at least 9 tiles (3x3 minimum)
      if (positions.length < 9) continue;

      // Compute center as centroid
      const cx = Math.round(positions.reduce((s, p) => s + p.x, 0) / positions.length);
      const cy = Math.round(positions.reduce((s, p) => s + p.y, 0) / positions.length);

      // Compute radius as max distance from centroid
      const radius = Math.max(
        3,
        Math.min(
          20,
          Math.round(
            Math.max(...positions.map((p) => Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2)))
          ),
        ),
      );

      const biomeType = terrainToBiomeType(baseTerrain);
      const center: Position = { x: cx, y: cy };
      biomeCounter++;

      biomes.push({
        id: createId<'BiomeId'>(`biome-${biomeCounter}`),
        type: biomeType,
        center,
        radius,
        dominant_terrain: baseTerrain,
        generation_origin: 1,
      });
    }
  }

  return biomes;
}

// ── Inheritance Logic ───────────────────────────────────────────

function inheritStructures(
  structures: Structure[],
  generationId: GenerationId,
  generationNumber: number,
): Structure[] {
  return structures
    .filter((s) => s.integrity > 0.5)
    .map((s) => ({
      ...s,
      decay: 0.6,
      inherited: true,
      is_ruin: true,
      generation_id: generationId,
      generation_number: generationNumber,
    }));
}

function inheritArtifacts(
  artifacts: Artifact[],
  generationId: GenerationId,
  generationNumber: number,
): Artifact[] {
  return artifacts
    .filter((a) => a.luminosity > 0.3)
    .map((a) => ({
      ...a,
      inherited: true,
      generation_id: generationId,
      generation_number: generationNumber,
    }));
}

function inheritInscriptions(
  inscriptions: Inscription[],
  generationId: GenerationId,
  generationNumber: number,
): Inscription[] {
  return inscriptions
    .filter((i) => i.surface === 'stone')
    .map((i) => ({
      ...i,
      legibility: i.legibility * 0.5,
      inherited: true,
      generation_id: generationId,
      generation_number: generationNumber,
    }));
}

function inheritTerrain(grid: TerrainGrid, seed: number): TerrainGrid {
  const freshGrid = generateTerrain(seed, grid.width, grid.height);

  // Merge: keep inherited terrain structure but reduce fertility 20%
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const oldTile = grid.tiles[y][x];
      const newTile = freshGrid.tiles[y][x];

      // Inherited tiles keep terrain type but lose fertility
      freshGrid.tiles[y][x] = {
        ...newTile,
        terrain: oldTile.terrain,
        elevation: oldTile.elevation,
        fertility: Math.max(0, oldTile.fertility * 0.8),
        inherited: true,
        last_modified_cycle: 0,
        structure_id: null,
        artifact_id: null,
      };
    }
  }

  // Generate fresh biomes on top of inherited terrain
  freshGrid.biomes = assignBiomes(freshGrid);
  return freshGrid;
}

function createAncestorEcho(
  ancestorPosition: Position,
  parentGenerationNumber: number,
  parentGenerationId: GenerationId,
  newGenerationId: GenerationId,
): Echo {
  return {
    id: createId<'EchoId'>(`echo-ancestor-gen${parentGenerationNumber}`),
    origin: {
      type: 'ancestor',
      generation_number: parentGenerationNumber,
      source_session_id: null,
    },
    position: ancestorPosition,
    dialogue_fragment: '... I was here once ... the patterns remain ...',
    opacity: 0.9,
    movement_pattern: 'wander',
    generation_id: newGenerationId,
    interactable: true,
    times_interacted: 0,
  };
}

// ── Default Atmosphere ──────────────────────────────────────────

function createDefaultAtmosphere(): Atmosphere {
  return {
    time_of_day: 'midday',
    weather: 'clear',
    light_intensity: 0.7,
    sky_color: '#87CEEB',
    ambient_particles: 'fireflies',
    emotional_source: {
      compass_direction: 'neutral',
      compass_magnitude: 0,
      dominant_pillar: 'self',
      dominant_pillar_value: 0.5,
    },
    consecutive_weather_cycles: 0,
  };
}

// ── World Creation ──────────────────────────────────────────────

interface CreateWorldParams {
  generationId: GenerationId;
  generationNumber: number;
  seed: number;
  inheritedWorld?: ARIAWorldState;
}

/** Creates a complete ARIAWorldState for a new generation. */
function createWorld(params: CreateWorldParams): ARIAWorldState {
  const { generationId, generationNumber, seed, inheritedWorld } = params;
  const now = createTimestamp();
  const GRID_SIZE = 64;
  const CENTER: Position = { x: 32, y: 32 };

  // Terrain
  const terrain = inheritedWorld
    ? inheritTerrain(inheritedWorld.terrain, seed)
    : generateTerrain(seed, GRID_SIZE, GRID_SIZE);

  // Update biome generation_origin
  for (const biome of terrain.biomes) {
    biome.generation_origin = generationNumber;
  }

  // Inherited entities
  const structures = inheritedWorld
    ? inheritStructures(inheritedWorld.structures, generationId, generationNumber)
    : [];

  const artifacts = inheritedWorld
    ? inheritArtifacts(inheritedWorld.artifacts, generationId, generationNumber)
    : [];

  const inscriptions = inheritedWorld
    ? inheritInscriptions(inheritedWorld.inscriptions, generationId, generationNumber)
    : [];

  // Create ancestor echo from the dead generation
  const echoes: Echo[] = [];
  if (inheritedWorld) {
    echoes.push(
      createAncestorEcho(
        inheritedWorld.aria_position,
        inheritedWorld.metadata.generation_number,
        inheritedWorld.metadata.generation_id,
        generationId,
      ),
    );
  }

  // Place inherited structures back on the grid
  for (const s of structures) {
    const { x, y } = s.position;
    if (x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE) {
      terrain.tiles[y][x].structure_id = s.id;
    }
  }

  // Place inherited artifacts back on the grid
  for (const a of artifacts) {
    const { x, y } = a.position;
    if (x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE) {
      terrain.tiles[y][x].artifact_id = a.id;
    }
  }

  const metadata: WorldMetadata = {
    generation_id: generationId,
    generation_number: generationNumber,
    world_age_cycles: 0,
    lifecycle_phase: 'birth',
    procedural_seed: seed,
    created_at: now,
    last_cycle_at: now,
    total_structures_built: structures.length,
    total_artifacts_created: artifacts.length,
    total_cycles_elapsed: 0,
    parent_generation_id: inheritedWorld?.metadata.generation_id ?? null,
    cause_of_ancestor_death: inheritedWorld?.metadata.cause_of_ancestor_death ?? null,
  };

  return {
    metadata,
    terrain,
    structures,
    artifacts,
    inscriptions,
    echoes,
    atmosphere: createDefaultAtmosphere(),
    visitor_footprints: [],
    aria_position: CENTER,
  };
}

// ── Exports ─────────────────────────────────────────────────────

export { createWorld, generateTerrain, assignBiomes };
export type { CreateWorldParams };
