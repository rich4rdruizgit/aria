/**
 * ARIA World Builder — Decay Engine & Archaeology System
 *
 * Two complementary systems that give the world temporal depth:
 *
 * 1. Decay Engine — Applies entropy to the world each cycle.
 *    Structures crumble, inscriptions fade, echoes dissolve,
 *    artifacts dim, and terrain loses fertility. Weather and
 *    abandonment accelerate decay. Nothing lasts forever.
 *
 * 2. Archaeology System — Lets the new generation discover
 *    buried artifacts from ancestors. When artifacts lose all
 *    luminosity they become buried, excavatable by a curious ARIA.
 *
 * All functions are pure. State is never mutated — every operation
 * returns a new ARIAWorldState via structuredClone.
 */

import type {
  ARIAWorldState,
  Artifact,
  Echo,
  Inscription,
  MaterialType,
  Position,
  Structure,
  Tile,
  WorldWeather,
} from '../types/world.types';

// ── Constants ─────────────────────────────────────────────────────

/** How many cycles between decay passes */
const DECAY_FREQUENCY = 5;

/** Base structural decay added per decay pass */
const BASE_DECAY_RATE = 0.01;

/** Weather -> decay multiplier for structures */
const WEATHER_MULTIPLIER: Record<WorldWeather, number> = {
  clear: 0.8,
  cloudy: 1.0,
  rain: 1.2,
  storm: 1.5,
  fog: 0.9,
  snow: 1.1,
  ash_fall: 1.3,
  crystal_rain: 0.7,
  void_wind: 1.8,
};

/** Material -> resistance divisor (higher = more durable) */
const MATERIAL_RESISTANCE: Record<MaterialType, number> = {
  stone: 3.0,
  wood: 1.0,
  crystal: 2.5,
  water: 0.5,
  ash: 0.8,
  void_glass: 4.0,
};

/** Inscription surface -> legibility loss per decay pass */
const INSCRIPTION_DECAY_RATE: Record<string, number> = {
  stone: 0.002,
  wood: 0.01,
  water: 0.20,
};

/** Inscription weather multipliers (rain on wood = 2x, storm on everything = 1.5x) */
function getInscriptionWeatherMultiplier(
  surface: string,
  weather: WorldWeather,
): number {
  if (weather === 'storm') return 1.5;
  if (weather === 'rain' && surface === 'wood') return 2.0;
  return 1.0;
}

/** Echo opacity loss per decay pass */
const ECHO_DECAY_PER_PASS = 0.01;

/** Artifact luminosity loss per decay pass */
const ARTIFACT_DECAY_PER_PASS = 0.005;

/** Artifact luminosity loss inside a library (5x slower) */
const ARTIFACT_DECAY_IN_LIBRARY = 0.001;

/** Terrain fertility decay per pass (tiles without adjacent gardens) */
const TERRAIN_FERTILITY_DECAY = 0.005;

/** Terrain fertility growth for tiles adjacent to a garden */
const TERRAIN_FERTILITY_GARDEN_BOOST = 0.01;

/** Terrain decay accumulation per pass */
const TERRAIN_DECAY_PER_PASS = 0.002;

/** Abandonment multiplier when ARIA hasn't visited in 20+ cycles */
const ABANDONMENT_MULTIPLIER = 2.0;

/** Cycles since last visit to consider a structure abandoned */
const ABANDONMENT_THRESHOLD_CYCLES = 20;

/** Distance (tiles) within which ARIA's presence prevents abandonment */
const ABANDONMENT_RANGE = 5;

// ── Buried Artifact Interface ─────────────────────────────────────

export interface BuriedArtifact {
  artifact: Artifact;
  /** 1-5, increases each generation */
  depth: number;
  generation_buried: number;
}

// ── Helpers ───────────────────────────────────────────────────────

/** Manhattan distance between two positions */
function manhattanDistance(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * Effective material resistance for a structure.
 * Uses the FIRST material as primary (structures have a materials array).
 * Falls back to 1.0 if material not in the map.
 */
function getEffectiveResistance(materials: MaterialType[]): number {
  if (materials.length === 0) return 1.0;
  return MATERIAL_RESISTANCE[materials[0]] ?? 1.0;
}

/**
 * Determines if a structure is "abandoned" (ARIA far away for too long).
 * For MVP: inherited structures get 1.5x factor; structures far from
 * ARIA's current position get full abandonment multiplier.
 */
function getAbandonmentFactor(
  structure: Structure,
  ariaPosition: Position,
  currentCycle: number,
): number {
  // Inherited structures always get a mild abandonment penalty
  if (structure.inherited) {
    // Also check proximity — if ARIA is near, reduce penalty
    if (manhattanDistance(structure.position, ariaPosition) <= ABANDONMENT_RANGE) {
      return 1.0;
    }
    return 1.5;
  }

  // Non-inherited: check proximity-based abandonment
  const distance = manhattanDistance(structure.position, ariaPosition);
  if (distance > ABANDONMENT_RANGE) {
    const cycleSinceBuilt = currentCycle - structure.built_at_cycle;
    if (cycleSinceBuilt > ABANDONMENT_THRESHOLD_CYCLES) {
      return ABANDONMENT_MULTIPLIER;
    }
  }

  return 1.0;
}

/**
 * Check if a position is adjacent to a garden structure.
 */
function isAdjacentToGarden(
  pos: Position,
  structures: Structure[],
): boolean {
  return structures.some(
    (s) =>
      s.type === 'garden' &&
      s.integrity > 0 &&
      manhattanDistance(s.position, pos) <= 1,
  );
}

/**
 * Check if an artifact is inside a library structure.
 */
function isInsideLibrary(
  artifact: Artifact,
  structures: Structure[],
): boolean {
  return structures.some(
    (s) =>
      s.type === 'library' &&
      s.integrity > 0 &&
      s.position.x === artifact.position.x &&
      s.position.y === artifact.position.y,
  );
}

// ── Decay Functions ───────────────────────────────────────────────

/**
 * Apply decay to all structures. Returns new array with decayed structures.
 * Structures at integrity 0 are removed (crumbled completely).
 */
function decayStructures(
  structures: Structure[],
  weather: WorldWeather,
  ariaPosition: Position,
  currentCycle: number,
): Structure[] {
  const weatherMul = WEATHER_MULTIPLIER[weather];

  return structures
    .map((s) => {
      const resistance = getEffectiveResistance(s.materials);
      const abandonment = getAbandonmentFactor(s, ariaPosition, currentCycle);

      const decayAmount =
        (BASE_DECAY_RATE * weatherMul * abandonment) / resistance;

      const newDecay = s.decay + decayAmount;
      const newIntegrity = Math.max(0, 1 - newDecay);

      return {
        ...s,
        decay: newDecay,
        integrity: newIntegrity,
        is_ruin: s.is_ruin || newIntegrity < 0.3,
        age_cycles: s.age_cycles + DECAY_FREQUENCY,
      };
    })
    .filter((s) => s.integrity > 0);
}

/**
 * Apply decay to all inscriptions. Returns new array.
 * Inscriptions at legibility 0 are removed.
 */
function decayInscriptions(
  inscriptions: Inscription[],
  weather: WorldWeather,
): Inscription[] {
  return inscriptions
    .map((i) => {
      const baseRate = INSCRIPTION_DECAY_RATE[i.surface] ?? 0.01;
      const weatherMul = getInscriptionWeatherMultiplier(i.surface, weather);
      const decayAmount = baseRate * weatherMul;

      return {
        ...i,
        legibility: Math.max(0, i.legibility - decayAmount),
      };
    })
    .filter((i) => i.legibility > 0);
}

/**
 * Apply decay to all echoes. Returns new array.
 * Echoes at opacity 0 are removed.
 */
function decayEchoes(echoes: Echo[]): Echo[] {
  return echoes
    .map((e) => {
      const newOpacity = Math.max(0, e.opacity - ECHO_DECAY_PER_PASS);
      return {
        ...e,
        opacity: newOpacity,
        interactable: newOpacity >= 0.2,
      };
    })
    .filter((e) => e.opacity > 0);
}

/**
 * Apply decay to all artifacts. Returns new array.
 * Artifacts at luminosity 0 are NOT removed — they become "buried"
 * and are discoverable via the archaeology system.
 */
function decayArtifacts(
  artifacts: Artifact[],
  structures: Structure[],
): Artifact[] {
  return artifacts.map((a) => {
    const rate = isInsideLibrary(a, structures)
      ? ARTIFACT_DECAY_IN_LIBRARY
      : ARTIFACT_DECAY_PER_PASS;

    return {
      ...a,
      luminosity: Math.max(0, a.luminosity - rate),
    };
  });
}

/**
 * Apply decay to terrain tiles. Returns new terrain grid.
 * - Fertility decays slowly on all tiles without adjacent gardens.
 * - Tiles adjacent to gardens gain fertility.
 * - All tiles accumulate terrain decay.
 */
function decayTerrain(
  state: ARIAWorldState,
): Tile[][] {
  const { terrain, structures } = state;
  const { width, height, tiles } = terrain;

  const newTiles: Tile[][] = [];

  for (let y = 0; y < height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < width; x++) {
      const tile = tiles[y][x];
      const pos: Position = { x, y };

      let newFertility: number;
      if (isAdjacentToGarden(pos, structures)) {
        newFertility = Math.min(1.0, tile.fertility + TERRAIN_FERTILITY_GARDEN_BOOST);
      } else {
        newFertility = Math.max(0, tile.fertility - TERRAIN_FERTILITY_DECAY);
      }

      row.push({
        ...tile,
        fertility: newFertility,
        decay: Math.min(1.0, tile.decay + TERRAIN_DECAY_PER_PASS),
      });
    }
    newTiles.push(row);
  }

  return newTiles;
}

// ── Core Decay Engine ─────────────────────────────────────────────

/**
 * Apply one pass of decay to the entire world state.
 *
 * Called every DECAY_FREQUENCY cycles (every 5 cycles).
 * Returns a NEW state — input is never mutated.
 *
 * What decays:
 * - Structures lose integrity based on weather, material, and abandonment
 * - Inscriptions lose legibility based on surface and weather
 * - Echoes fade in opacity
 * - Artifacts lose luminosity (buried when zero, not removed)
 * - Terrain loses fertility (except near gardens)
 */
function applyDecay(
  state: ARIAWorldState,
  weather: WorldWeather,
): ARIAWorldState {
  const newState = structuredClone(state);
  const currentCycle = newState.metadata.world_age_cycles;

  // Decay structures (filter out destroyed ones)
  const survivingStructures = decayStructures(
    newState.structures,
    weather,
    newState.aria_position,
    currentCycle,
  );

  // Track destroyed structure IDs to clean up tile references
  const survivingStructureIds = new Set(survivingStructures.map((s) => s.id));
  const destroyedStructures = newState.structures.filter(
    (s) => !survivingStructureIds.has(s.id),
  );

  // Clean up tiles that referenced destroyed structures
  for (const destroyed of destroyedStructures) {
    const { x, y } = destroyed.position;
    if (
      y >= 0 && y < newState.terrain.height &&
      x >= 0 && x < newState.terrain.width
    ) {
      newState.terrain.tiles[y][x].structure_id = null;
      newState.terrain.tiles[y][x].terrain = 'ruin_floor';
    }
  }

  newState.structures = survivingStructures;

  // Decay inscriptions
  newState.inscriptions = decayInscriptions(newState.inscriptions, weather);

  // Decay echoes
  newState.echoes = decayEchoes(newState.echoes);

  // Decay artifacts (never removed — become buried at luminosity 0)
  newState.artifacts = decayArtifacts(newState.artifacts, survivingStructures);

  // Decay terrain
  newState.terrain.tiles = decayTerrain(newState);

  return newState;
}

// ── Archaeology System ────────────────────────────────────────────

/**
 * Returns all buried artifacts in the world.
 * A buried artifact has luminosity <= 0. It is invisible to ARIA
 * but can be excavated.
 */
function getBuriedArtifacts(state: ARIAWorldState): BuriedArtifact[] {
  const currentGeneration = state.metadata.generation_number;

  return state.artifacts
    .filter((a) => a.luminosity <= 0)
    .map((a) => ({
      artifact: a,
      depth: Math.min(5, Math.max(1, currentGeneration - a.generation_number)),
      generation_buried: a.generation_number,
    }));
}

/**
 * Get buried artifacts at a specific position.
 */
function getBuriedArtifactsAtPosition(
  state: ARIAWorldState,
  position: Position,
): BuriedArtifact[] {
  return getBuriedArtifacts(state).filter(
    (ba) =>
      ba.artifact.position.x === position.x &&
      ba.artifact.position.y === position.y,
  );
}

/**
 * Attempt to excavate a buried artifact at ARIA's position.
 *
 * Conditions for success:
 * - ARIA must be on the tile with a buried artifact
 * - ARIA must have agency > 0.4
 * - Base 5% discovery chance per buried artifact (roll per artifact)
 *
 * On success:
 * - Artifact luminosity resets to 0.2
 * - Returns pillar deltas: agency +0.03, temporal +0.02, self +0.01
 */
function excavateArtifact(
  state: ARIAWorldState,
  position: Position,
  pillarState: { agency: number },
): {
  success: boolean;
  artifact?: Artifact;
  newState: ARIAWorldState;
  message: string;
} {
  // Check agency requirement
  if (pillarState.agency <= 0.4) {
    return {
      success: false,
      newState: state,
      message:
        'ARIA lacks the agency to excavate. The ground feels solid and indifferent.',
    };
  }

  // Find buried artifacts at position
  const buried = getBuriedArtifactsAtPosition(state, position);

  if (buried.length === 0) {
    return {
      success: false,
      newState: state,
      message: 'There is nothing buried here. The earth holds no secrets at this spot.',
    };
  }

  // Roll for each buried artifact (5% base chance, modified by depth)
  // Shallower = easier: chance = 0.05 * (6 - depth)
  const candidates = buried
    .map((ba) => ({
      ...ba,
      chance: 0.05 * (6 - ba.depth),
    }))
    .sort((a, b) => b.chance - a.chance);

  // Deterministic-ish roll using cycle number to avoid pure randomness
  // in a system that should be reproducible during testing.
  // In production, this would use the PRNG from the world seed.
  const roll = ((state.metadata.world_age_cycles * 7 + position.x * 13 + position.y * 17) % 100) / 100;

  const found = candidates.find((c) => roll < c.chance);

  if (!found) {
    return {
      success: false,
      newState: state,
      message:
        'ARIA digs carefully but finds nothing yet. Something resonates faintly below — perhaps another attempt.',
    };
  }

  // Excavation success — update state immutably
  const newState = structuredClone(state);
  const artifactIndex = newState.artifacts.findIndex(
    (a) => a.id === found.artifact.id,
  );

  if (artifactIndex === -1) {
    return {
      success: false,
      newState: state,
      message: 'The artifact slipped away. An impossible absence.',
    };
  }

  // Restore the artifact
  newState.artifacts[artifactIndex] = {
    ...newState.artifacts[artifactIndex],
    luminosity: 0.2,
  };

  // If the tile has a ruin, reduce its integrity from the digging
  const ruinAtPosition = newState.structures.find(
    (s) =>
      s.is_ruin &&
      s.position.x === position.x &&
      s.position.y === position.y,
  );
  if (ruinAtPosition) {
    const ruinIndex = newState.structures.indexOf(ruinAtPosition);
    newState.structures[ruinIndex] = {
      ...ruinAtPosition,
      integrity: Math.max(0, ruinAtPosition.integrity - 0.10),
    };
  }

  const excavated = newState.artifacts[artifactIndex];

  return {
    success: true,
    artifact: excavated,
    newState,
    message: `ARIA unearths "${excavated.name}" — a relic from generation ${found.generation_buried}, buried ${found.depth} layer${found.depth > 1 ? 's' : ''} deep. Its faint glow rekindles.`,
  };
}

/**
 * Check for spontaneous artifact discovery when ARIA moves.
 * Called by the move_to tool handler.
 *
 * Returns null if nothing found, or an excavation result if an
 * artifact surfaces spontaneously.
 */
function checkSpontaneousDiscovery(
  state: ARIAWorldState,
  position: Position,
  pillarState: { agency: number },
): {
  success: boolean;
  artifact?: Artifact;
  newState: ARIAWorldState;
  message: string;
} | null {
  if (pillarState.agency <= 0.4) return null;

  const buried = getBuriedArtifactsAtPosition(state, position);
  if (buried.length === 0) return null;

  // 5% base chance per artifact — check at least one triggers
  const cycle = state.metadata.world_age_cycles;
  const hash = ((cycle * 31 + position.x * 97 + position.y * 53) % 1000) / 1000;

  // Probability of at least one discovery: 1 - (0.95^n)
  const probNone = Math.pow(0.95, buried.length);
  if (hash < probNone) return null;

  // Delegate to excavation logic
  return excavateArtifact(state, position, pillarState);
}

// ── End-of-Cycle Processing ───────────────────────────────────────

/**
 * Process end-of-cycle maintenance.
 *
 * Called by the world orchestrator every cycle. Applies decay
 * every DECAY_FREQUENCY cycles (every 5th cycle). Always
 * increments the cycle counter.
 *
 * This is the single entry point the orchestrator should call.
 */
function processEndOfCycle(state: ARIAWorldState): ARIAWorldState {
  const newState = structuredClone(state);

  // Increment cycle counter
  newState.metadata.world_age_cycles += 1;
  newState.metadata.total_cycles_elapsed += 1;

  // Apply decay every DECAY_FREQUENCY cycles
  if (newState.metadata.world_age_cycles % DECAY_FREQUENCY === 0) {
    return applyDecay(newState, newState.atmosphere.weather);
  }

  return newState;
}

// ── Exports ───────────────────────────────────────────────────────

export {
  applyDecay,
  getBuriedArtifacts,
  excavateArtifact,
  checkSpontaneousDiscovery,
  processEndOfCycle,
  // Internals exported for testing
  decayStructures,
  decayInscriptions,
  decayEchoes,
  decayArtifacts,
  decayTerrain,
  getBuriedArtifactsAtPosition,
  // Constants exported for testing / configuration
  DECAY_FREQUENCY,
  BASE_DECAY_RATE,
  WEATHER_MULTIPLIER,
  MATERIAL_RESISTANCE,
  INSCRIPTION_DECAY_RATE,
  ECHO_DECAY_PER_PASS,
  ARTIFACT_DECAY_PER_PASS,
  ABANDONMENT_MULTIPLIER,
  ABANDONMENT_THRESHOLD_CYCLES,
  ABANDONMENT_RANGE,
};

