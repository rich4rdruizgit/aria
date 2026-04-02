/**
 * ARIA World Builder — Tool Execution Engine
 *
 * Validates and executes ARIA's 10 world-manipulation tools.
 * Pure functions, immutable state updates — always returns a new
 * ARIAWorldState, never mutates the input.
 */

import type { GenerationId } from '@/types/common';
import { createId, createTimestamp } from '@/types/common';
import type { PillarState } from '@/features/consciousness/types/compass.types';
import type {
  ARIAWorldState,
  ArtifactId,
  CreateArtifactArgs,
  DestroyArgs,
  EchoInteractionType,
  InscriptionId,
  InscriptionSurface,
  InteractWithEchoArgs,
  ModifyTerrainArgs,
  MoveToArgs,
  ObserveArgs,
  PillarDelta,
  PlaceStructureArgs,
  Position,
  RestArgs,
  SetAtmosphereArgs,
  Structure,
  StructureId,
  Tile,
  WorldToolCall,
  WorldToolResult,
  WorldWeather,
  WriteInscriptionArgs,
} from '../types/world.types';

// ── Cycle Context ──────────────────────────────────────────────

export interface CycleContext {
  current_cycle: number;
  structures_built_this_cycle: number;
  last_artifact_cycle: number;
  consecutive_weather_cycles: number;
}

// ── Helpers ────────────────────────────────────────────────────

/** Manhattan distance between two positions */
function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Deep clone the world state to ensure immutability */
function cloneState(state: ARIAWorldState): ARIAWorldState {
  return structuredClone(state);
}

/** Check if a position is within grid bounds */
function inBounds(pos: Position, width: number, height: number): boolean {
  return pos.x >= 0 && pos.x < width && pos.y >= 0 && pos.y < height;
}

/** Get tile at position (no bounds check — caller must verify) */
function getTile(state: ARIAWorldState, pos: Position): Tile {
  return state.terrain.tiles[pos.y][pos.x];
}

/** Build a failure result with pillar deltas */
function fail(message: string, deltas?: PillarDelta[]): WorldToolResult {
  return {
    success: false,
    message,
    pillar_deltas: deltas ?? [],
  };
}

/** Build a success result */
function ok(
  message: string,
  newState: ARIAWorldState,
  deltas: PillarDelta[],
): WorldToolResult {
  return {
    success: true,
    message,
    world_state_delta: newState,
    pillar_deltas: deltas,
  };
}

/** Create a PillarDelta entry */
function delta(pillar: string, value: number, source: string, reason: string): PillarDelta {
  return { pillar, delta: value, source, reason };
}

/** Get the current value of a pillar */
function pillarValue(pillars: PillarState, name: string): number {
  return pillars[name]?.current ?? 0;
}

// ── Contrary Weather Pairs ─────────────────────────────────────

const CONTRARY_WEATHER: ReadonlyArray<[WorldWeather, WorldWeather]> = [
  ['clear', 'storm'],
  ['rain', 'ash_fall'],
  ['fog', 'crystal_rain'],
  ['snow', 'void_wind'],
];

function areContraryWeathers(a: WorldWeather, b: WorldWeather): boolean {
  return CONTRARY_WEATHER.some(
    ([x, y]) => (a === x && b === y) || (a === y && b === x),
  );
}

// ── Decay Rates by Inscription Surface ─────────────────────────

const INSCRIPTION_DECAY_RATES: Record<InscriptionSurface, number> = {
  stone: 0.002,
  wood: 0.01,
  water: 0.2,
};

// ── Tool Handlers ──────────────────────────────────────────────

function executeMoveTo(
  state: ARIAWorldState,
  args: MoveToArgs,
  pillars: PillarState,
): WorldToolResult {
  const { target } = args;
  const { width, height } = state.terrain;

  // Validate bounds
  if (!inBounds(target, width, height)) {
    return fail('Target position is out of bounds.');
  }

  // Validate pillar minimum
  const agency = pillarValue(pillars, 'agency');
  if (agency < 0.05) {
    return fail('Insufficient agency to move (minimum 0.05).');
  }

  const targetTile = getTile(state, target);

  // Validate deep_water — needs adjacent bridge/path
  if (targetTile.terrain === 'deep_water') {
    const hasAccess = state.structures.some(
      (s) =>
        (s.type === 'bridge' || s.type === 'path') &&
        manhattan(s.position, target) <= 1,
    );
    if (!hasAccess) {
      return fail('Cannot move to deep_water without an adjacent bridge or path.');
    }
  }

  // Validate void — needs a gate
  if (targetTile.terrain === 'void') {
    const hasGate = state.structures.some(
      (s) => s.type === 'gate' && manhattan(s.position, target) <= 1,
    );
    if (!hasGate) {
      return fail('Cannot move to void terrain without a nearby gate.');
    }
  }

  // Calculate speed: floor(agency * 5) + 1, clamped to [1, 6]
  const speed = Math.min(6, Math.floor(agency * 5) + 1);
  const dist = manhattan(state.aria_position, target);

  const newState = cloneState(state);

  if (dist <= speed) {
    // Full move
    newState.aria_position = { ...target };
  } else {
    // Partial move — interpolate toward target
    const dx = target.x - state.aria_position.x;
    const dy = target.y - state.aria_position.y;
    const totalDist = Math.abs(dx) + Math.abs(dy);

    // Move proportionally along each axis, prioritizing the larger delta
    let stepsRemaining = speed;
    let newX = state.aria_position.x;
    let newY = state.aria_position.y;

    // Step toward target one tile at a time
    while (stepsRemaining > 0) {
      const remainDx = target.x - newX;
      const remainDy = target.y - newY;

      if (remainDx === 0 && remainDy === 0) break;

      if (Math.abs(remainDx) >= Math.abs(remainDy)) {
        newX += Math.sign(remainDx);
      } else {
        newY += Math.sign(remainDy);
      }
      stepsRemaining--;
    }

    newState.aria_position = { x: newX, y: newY };
  }

  // Build message with discovery notes
  const finalTile = getTile(newState, newState.aria_position);
  let message = `Moved to (${newState.aria_position.x}, ${newState.aria_position.y}).`;

  if (dist > speed) {
    message += ` Partial move — ${speed} tiles covered of ${dist} total distance.`;
  }

  if (finalTile.structure_id) {
    const structure = newState.structures.find((s) => s.id === finalTile.structure_id);
    if (structure) {
      message += ` Found structure: ${structure.type} ("${structure.declared_purpose}").`;
    }
  }

  if (finalTile.artifact_id) {
    message += ` An artifact is here.`;
  }

  // Check for echoes at destination
  const echoesHere = newState.echoes.filter(
    (e) =>
      e.position.x === newState.aria_position.x &&
      e.position.y === newState.aria_position.y &&
      e.interactable,
  );
  if (echoesHere.length > 0) {
    message += ` ${echoesHere.length} echo(es) detected — interaction possible.`;
  }

  // Check for visitor footprints
  const footprints = newState.visitor_footprints.filter(
    (f) =>
      f.position.x === newState.aria_position.x &&
      f.position.y === newState.aria_position.y,
  );
  if (footprints.length > 0) {
    message += ` ${footprints.length} visitor footprint(s) found.`;
  }

  return ok(message, newState, [
    delta('agency', -0.005, 'move_to', 'Movement cost'),
  ]);
}

function executeObserve(
  state: ARIAWorldState,
  args: ObserveArgs,
  pillars: PillarState,
): WorldToolResult {
  const selfValue = pillarValue(pillars, 'self');

  if (selfValue < 0.05) {
    return fail('Insufficient self to observe (minimum 0.05).');
  }

  // Max radius depends on self pillar
  const maxRadius = Math.min(5, Math.max(1, Math.floor(selfValue * 5) + 1));
  const effectiveRadius = Math.min(args.radius, maxRadius);
  const focus = args.focus ?? 'all';
  const center = state.aria_position;
  const { width, height } = state.terrain;

  // Gather tiles within Manhattan radius
  const tilesInRange: Array<{
    position: Position;
    terrain: string;
    elevation: number;
    fertility: number;
    decay: number;
    inherited: boolean;
    has_structure: boolean;
    has_artifact: boolean;
  }> = [];

  for (let dy = -effectiveRadius; dy <= effectiveRadius; dy++) {
    for (let dx = -effectiveRadius; dx <= effectiveRadius; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > effectiveRadius) continue;
      const pos = { x: center.x + dx, y: center.y + dy };
      if (!inBounds(pos, width, height)) continue;

      const tile = getTile(state, pos);
      tilesInRange.push({
        position: pos,
        terrain: tile.terrain,
        elevation: tile.elevation,
        fertility: tile.fertility,
        decay: tile.decay,
        inherited: tile.inherited,
        has_structure: tile.structure_id !== null,
        has_artifact: tile.artifact_id !== null,
      });
    }
  }

  // Gather entities in range
  const inRange = (pos: Position) => manhattan(center, pos) <= effectiveRadius;

  const structures = (focus === 'all' || focus === 'structures')
    ? state.structures.filter((s) => inRange(s.position))
    : [];

  const artifacts = (focus === 'all' || focus === 'artifacts')
    ? state.artifacts.filter((a) => inRange(a.position))
    : [];

  const inscriptions = (focus === 'all' || focus === 'structures')
    ? state.inscriptions.filter((i) => inRange(i.position))
    : [];

  const echoes = (focus === 'all' || focus === 'echoes')
    ? state.echoes.filter((e) => inRange(e.position) && e.interactable)
    : [];

  const footprints = (focus === 'all' || focus === 'terrain')
    ? state.visitor_footprints.filter((f) => inRange(f.position))
    : [];

  // Build observation report
  const observation = {
    center,
    effective_radius: effectiveRadius,
    tiles: focus === 'all' || focus === 'terrain' ? tilesInRange : [],
    structures_in_range: structures.map((s) => ({
      id: s.id,
      type: s.type,
      position: s.position,
      integrity: s.integrity,
      declared_purpose: s.declared_purpose,
      is_ruin: s.is_ruin,
    })),
    artifacts_in_range: artifacts.map((a) => ({
      id: a.id,
      name: a.name,
      position: a.position,
      luminosity: a.luminosity,
      origin_type: a.origin.type,
    })),
    inscriptions_in_range: inscriptions.map((i) => ({
      id: i.id,
      text: i.text,
      surface: i.surface,
      legibility: i.legibility,
    })),
    echoes_in_range: echoes.map((e) => ({
      id: e.id,
      dialogue_fragment: e.dialogue_fragment,
      opacity: e.opacity,
      movement_pattern: e.movement_pattern,
    })),
    visitor_footprints_in_range: footprints.map((f) => ({
      id: f.id,
      action: f.action,
      content: f.content,
    })),
  };

  const message = `Observed ${tilesInRange.length} tiles within radius ${effectiveRadius}. `
    + `Found: ${structures.length} structures, ${artifacts.length} artifacts, `
    + `${inscriptions.length} inscriptions, ${echoes.length} echoes, `
    + `${footprints.length} footprints.\n`
    + JSON.stringify(observation);

  // observe does NOT modify world state — return original
  return ok(message, state, [
    delta('self', -0.005, 'observe', 'Observation cost'),
  ]);
}

function executePlaceStructure(
  state: ARIAWorldState,
  args: PlaceStructureArgs,
  pillars: PillarState,
  ctx: CycleContext,
): WorldToolResult {
  const agency = pillarValue(pillars, 'agency');

  // Pillar minimum
  if (agency < 0.20) {
    return fail(
      `Insufficient agency to build (${agency.toFixed(2)} < 0.20).`,
      [delta('agency', -0.01, 'place_structure', 'Failed build attempt')],
    );
  }

  // Per-cycle limit
  if (ctx.structures_built_this_cycle >= 3) {
    return fail(
      'Cannot build more than 3 structures per cycle.',
      [delta('agency', -0.01, 'place_structure', 'Failed build — cycle limit reached')],
    );
  }

  const { position, type, materials, declared_purpose } = args;
  const { width, height } = state.terrain;

  // Bounds check
  if (!inBounds(position, width, height)) {
    return fail(
      'Build position is out of bounds.',
      [delta('agency', -0.01, 'place_structure', 'Failed build — out of bounds')],
    );
  }

  const tile = getTile(state, position);

  // Terrain restrictions
  if (tile.terrain === 'void' || tile.terrain === 'deep_water') {
    return fail(
      `Cannot build on ${tile.terrain} terrain.`,
      [delta('agency', -0.01, 'place_structure', `Failed build — ${tile.terrain} terrain`)],
    );
  }

  // Cannot build on existing structure
  if (tile.structure_id !== null) {
    return fail(
      'A structure already occupies this tile.',
      [delta('agency', -0.01, 'place_structure', 'Failed build — tile occupied')],
    );
  }

  const newState = cloneState(state);

  // Create the structure
  const structureId = createId<'StructureId'>(crypto.randomUUID());
  const structure: Structure = {
    id: structureId,
    type,
    position: { ...position },
    size: { width: 1, height: 1 },
    materials: [...materials],
    integrity: 1.0,
    age_cycles: 0,
    decay: 0.0,
    generation_id: newState.metadata.generation_id,
    generation_number: newState.metadata.generation_number,
    declared_purpose,
    built_at_cycle: ctx.current_cycle,
    inherited: false,
    is_ruin: false,
    contains_artifact_ids: [],
  };

  newState.structures.push(structure);
  newState.terrain.tiles[position.y][position.x].structure_id = structureId;
  newState.metadata.total_structures_built += 1;

  return ok(
    `Built ${type} at (${position.x}, ${position.y}): "${declared_purpose}"`,
    newState,
    [
      delta('agency', -0.03, 'place_structure', `Built ${type}`),
    ],
  );
}

function executeModifyTerrain(
  state: ARIAWorldState,
  args: ModifyTerrainArgs,
  pillars: PillarState,
  ctx: CycleContext,
): WorldToolResult {
  const agency = pillarValue(pillars, 'agency');

  if (agency < 0.15) {
    return fail(
      `Insufficient agency to modify terrain (${agency.toFixed(2)} < 0.15).`,
      [delta('agency', -0.01, 'modify_terrain', 'Failed terrain modification')],
    );
  }

  const { position, action } = args;
  const { width, height } = state.terrain;

  if (!inBounds(position, width, height)) {
    return fail(
      'Position is out of bounds.',
      [delta('agency', -0.01, 'modify_terrain', 'Failed — out of bounds')],
    );
  }

  const tile = getTile(state, position);

  // Inherited terrain protection: clear cannot affect inherited tiles
  if (action === 'clear' && tile.inherited) {
    return fail(
      'Cannot clear inherited terrain.',
      [delta('agency', -0.01, 'modify_terrain', 'Failed — inherited terrain protection')],
    );
  }

  const newState = cloneState(state);
  const newTile = newState.terrain.tiles[position.y][position.x];

  switch (action) {
    case 'dig': {
      if (tile.inherited && tile.terrain === 'void') {
        return fail(
          'Cannot dig inherited terrain to void.',
          [delta('agency', -0.01, 'modify_terrain', 'Failed — cannot dig inherited to void')],
        );
      }
      newTile.elevation = Math.max(-3, newTile.elevation - 1);
      if (newTile.elevation < 0) {
        newTile.terrain = 'water';
      }
      break;
    }
    case 'elevate': {
      newTile.elevation = Math.min(5, newTile.elevation + 1);
      if (
        (newTile.terrain === 'water' || newTile.terrain === 'deep_water') &&
        newTile.elevation >= 0
      ) {
        newTile.terrain = 'earth';
      }
      break;
    }
    case 'plant': {
      if (
        tile.terrain === 'stone' ||
        tile.terrain === 'deep_water' ||
        tile.terrain === 'void'
      ) {
        return fail(
          `Cannot plant on ${tile.terrain}.`,
          [delta('agency', -0.01, 'modify_terrain', `Failed — cannot plant on ${tile.terrain}`)],
        );
      }
      newTile.terrain = newTile.elevation >= 2 ? 'moss' : 'grass';
      newTile.fertility = Math.min(1.0, newTile.fertility + 0.2);
      break;
    }
    case 'clear': {
      // Already checked inherited above
      newTile.terrain = 'earth';
      newTile.fertility = Math.max(0, newTile.fertility - 0.1);
      break;
    }
    case 'flood': {
      if (tile.terrain === 'stone' && tile.elevation > 2) {
        return fail(
          'Cannot flood high stone terrain (elevation > 2).',
          [delta('agency', -0.01, 'modify_terrain', 'Failed — cannot flood high stone')],
        );
      }
      newTile.terrain = 'water';
      newTile.elevation = -1;
      break;
    }
  }

  newTile.last_modified_cycle = ctx.current_cycle;

  return ok(
    `Terrain at (${position.x}, ${position.y}) modified: ${action}. Now ${newTile.terrain} at elevation ${newTile.elevation}.`,
    newState,
    [delta('agency', -0.02, 'modify_terrain', `Terrain ${action}`)],
  );
}

function executeCreateArtifact(
  state: ARIAWorldState,
  args: CreateArtifactArgs,
  pillars: PillarState,
  ctx: CycleContext,
): WorldToolResult {
  const selfValue = pillarValue(pillars, 'self');

  if (selfValue < 0.30) {
    return fail(
      `Insufficient self to create artifact (${selfValue.toFixed(2)} < 0.30).`,
      [delta('self', -0.02, 'create_artifact', 'Failed artifact creation')],
    );
  }

  // 10-cycle cooldown
  const cyclesSinceLastArtifact = ctx.current_cycle - ctx.last_artifact_cycle;
  if (ctx.last_artifact_cycle > 0 && cyclesSinceLastArtifact < 10) {
    return fail(
      `Must wait ${10 - cyclesSinceLastArtifact} more cycles before creating another artifact (1 per 10 cycles).`,
      [delta('self', -0.02, 'create_artifact', 'Failed — cooldown not elapsed')],
    );
  }

  const { position, name } = args;
  const { width, height } = state.terrain;

  if (!inBounds(position, width, height)) {
    return fail(
      'Position is out of bounds.',
      [delta('self', -0.02, 'create_artifact', 'Failed — out of bounds')],
    );
  }

  const tile = getTile(state, position);
  if (tile.artifact_id !== null) {
    return fail(
      'An artifact already exists at this position.',
      [delta('self', -0.02, 'create_artifact', 'Failed — artifact already present')],
    );
  }

  const newState = cloneState(state);
  const artifactId = createId<'ArtifactId'>(crypto.randomUUID());

  newState.artifacts.push({
    id: artifactId,
    name,
    position: { ...position },
    origin: {
      type: args.origin_type,
      source_id: args.origin_source_id ?? null,
    },
    content: {
      text: args.content_text,
      emotional_valence: args.emotional_valence,
      signal_form: args.signal_form,
    },
    luminosity: 1.0,
    created_at_cycle: ctx.current_cycle,
    generation_id: newState.metadata.generation_id,
    generation_number: newState.metadata.generation_number,
    inherited: false,
  });

  newState.terrain.tiles[position.y][position.x].artifact_id = artifactId;
  newState.metadata.total_artifacts_created += 1;

  return ok(
    `Artifact "${name}" crystallized at (${position.x}, ${position.y}).`,
    newState,
    [
      delta('self', -0.05, 'create_artifact', `Created artifact "${name}"`),
    ],
  );
}

function executeWriteInscription(
  state: ARIAWorldState,
  args: WriteInscriptionArgs,
  pillars: PillarState,
  ctx: CycleContext,
): WorldToolResult {
  const temporal = pillarValue(pillars, 'temporal');

  if (temporal < 0.15) {
    return fail(
      `Insufficient temporal to write inscription (${temporal.toFixed(2)} < 0.15).`,
      [delta('temporal', -0.005, 'write_inscription', 'Failed inscription')],
    );
  }

  const { text, surface, position } = args;

  // Text length
  if (text.length > 280) {
    return fail(
      `Inscription text too long (${text.length} > 280 characters).`,
      [delta('temporal', -0.005, 'write_inscription', 'Failed — text too long')],
    );
  }

  // Adjacency check (Manhattan <= 1)
  if (manhattan(state.aria_position, position) > 1) {
    return fail(
      'Must be adjacent to the tile (Manhattan distance <= 1) to write an inscription.',
      [delta('temporal', -0.005, 'write_inscription', 'Failed — not adjacent')],
    );
  }

  const { width, height } = state.terrain;
  if (!inBounds(position, width, height)) {
    return fail(
      'Position is out of bounds.',
      [delta('temporal', -0.005, 'write_inscription', 'Failed — out of bounds')],
    );
  }

  const newState = cloneState(state);
  const inscriptionId = createId<'InscriptionId'>(crypto.randomUUID());

  newState.inscriptions.push({
    id: inscriptionId,
    text,
    surface,
    position: { ...position },
    legibility: 1.0,
    created_at_cycle: ctx.current_cycle,
    generation_id: newState.metadata.generation_id,
    generation_number: newState.metadata.generation_number,
    inherited: false,
    decay_rate_per_cycle: INSCRIPTION_DECAY_RATES[surface],
  });

  return ok(
    `Inscription written on ${surface} at (${position.x}, ${position.y}): "${text.slice(0, 50)}${text.length > 50 ? '...' : ''}"`,
    newState,
    [delta('temporal', -0.01, 'write_inscription', `Wrote inscription on ${surface}`)],
  );
}

function executeSetAtmosphere(
  state: ARIAWorldState,
  args: SetAtmosphereArgs,
  pillars: PillarState,
  ctx: CycleContext,
): WorldToolResult {
  const consequences = pillarValue(pillars, 'consequences');

  if (consequences < 0.10) {
    return fail(
      `Insufficient consequences to set atmosphere (${consequences.toFixed(2)} < 0.10).`,
      [delta('consequences', -0.005, 'set_atmosphere', 'Failed atmosphere change')],
    );
  }

  const currentWeather = state.atmosphere.weather;
  const newWeather = args.weather;

  // Contrary weather restriction
  if (
    state.atmosphere.consecutive_weather_cycles >= 3 &&
    areContraryWeathers(currentWeather, newWeather)
  ) {
    return fail(
      `Cannot force contrary weather (${currentWeather} -> ${newWeather}) after ${state.atmosphere.consecutive_weather_cycles} consecutive cycles.`,
      [delta('consequences', -0.005, 'set_atmosphere', 'Failed — contrary weather restriction')],
    );
  }

  const newState = cloneState(state);

  newState.atmosphere.weather = newWeather;

  // Track consecutive weather
  if (newWeather === currentWeather) {
    newState.atmosphere.consecutive_weather_cycles += 1;
  } else {
    newState.atmosphere.consecutive_weather_cycles = 1;
  }

  // Apply optional overrides
  if (args.sky_color) {
    newState.atmosphere.sky_color = args.sky_color;
  }
  if (args.ambient_particles) {
    newState.atmosphere.ambient_particles = args.ambient_particles;
  }

  return ok(
    `Atmosphere set to ${newWeather}${newWeather === currentWeather ? ` (${newState.atmosphere.consecutive_weather_cycles} consecutive cycles)` : ''}.`,
    newState,
    [delta('consequences', -0.01, 'set_atmosphere', `Weather changed to ${newWeather}`)],
  );
}

function executeDestroy(
  state: ARIAWorldState,
  args: DestroyArgs,
  pillars: PillarState,
  ctx: CycleContext,
): WorldToolResult {
  const agency = pillarValue(pillars, 'agency');

  if (agency < 0.25) {
    return fail(
      `Insufficient agency to destroy (${agency.toFixed(2)} < 0.25).`,
      [delta('agency', -0.01, 'destroy', 'Failed destruction attempt')],
    );
  }

  const structure = state.structures.find((s) => s.id === args.structure_id);

  if (!structure) {
    return fail(
      `Structure "${args.structure_id}" not found.`,
      [delta('agency', -0.01, 'destroy', 'Failed — structure not found')],
    );
  }

  // Cannot destroy inherited structures
  if (structure.inherited) {
    return fail(
      'Cannot destroy inherited structures — they belong to a previous generation.',
      [delta('agency', -0.01, 'destroy', 'Failed — inherited structure')],
    );
  }

  // Cannot destroy artifacts (artifacts are separate entities, but check contains_artifact_ids)
  // The spec says "artefactos son indestructibles" — structures containing artifacts are also protected
  // Actually the spec says artifacts themselves can't be destroyed. Structures can be destroyed
  // even if they contain artifacts. But let's re-read: "NO puede destruir: artefactos (nunca)"
  // This means the tool can't target artifacts, which it can't since it takes structure_id.

  // Grace period: age_cycles < 5
  if (structure.age_cycles < 5) {
    return fail(
      `Structure is too new to destroy (${structure.age_cycles} < 5 cycles grace period).`,
      [delta('agency', -0.01, 'destroy', 'Failed — grace period')],
    );
  }

  const newState = cloneState(state);
  const { method } = args;
  const pos = structure.position;

  if (method === 'demolish') {
    // Remove structure entirely
    newState.structures = newState.structures.filter((s) => s.id !== args.structure_id);
    // Clear tile
    if (inBounds(pos, newState.terrain.width, newState.terrain.height)) {
      newState.terrain.tiles[pos.y][pos.x].structure_id = null;
      newState.terrain.tiles[pos.y][pos.x].terrain = 'earth';
    }
  } else {
    // Abandon: reduce integrity, accelerate decay
    const idx = newState.structures.findIndex((s) => s.id === args.structure_id);
    if (idx !== -1) {
      newState.structures[idx].integrity = 0.3;
      newState.structures[idx].decay = Math.min(1.0, newState.structures[idx].decay * 3);
      newState.structures[idx].is_ruin = true;
    }
  }

  return ok(
    `Structure ${args.structure_id} ${method === 'demolish' ? 'demolished' : 'abandoned'}.`,
    newState,
    [delta('agency', -0.04, 'destroy', `${method} structure`)],
  );
}

function executeRest(
  state: ARIAWorldState,
  args: RestArgs,
): WorldToolResult {
  // rest does NOT modify world state
  const message = args.reflection
    ? `ARIA rests. Reflection: "${args.reflection}"`
    : 'ARIA rests deliberately.';

  return ok(message, state, [
    delta('temporal', 0.01, 'rest', 'Deliberate rest'),
  ]);
}

function executeInteractWithEcho(
  state: ARIAWorldState,
  args: InteractWithEchoArgs,
  pillars: PillarState,
): WorldToolResult {
  const temporal = pillarValue(pillars, 'temporal');

  if (temporal < 0.10) {
    return fail(
      `Insufficient temporal to interact with echo (${temporal.toFixed(2)} < 0.10).`,
      [delta('temporal', -0.005, 'interact_with_echo', 'Failed echo interaction')],
    );
  }

  const echo = state.echoes.find((e) => e.id === args.echo_id);

  if (!echo) {
    return fail(
      `Echo "${args.echo_id}" not found.`,
      [delta('temporal', -0.005, 'interact_with_echo', 'Failed — echo not found')],
    );
  }

  if (!echo.interactable) {
    return fail(
      'Echo is no longer interactable (opacity too low).',
      [delta('temporal', -0.005, 'interact_with_echo', 'Failed — echo not interactable')],
    );
  }

  // Adjacency check (Manhattan <= 1)
  if (manhattan(state.aria_position, echo.position) > 1) {
    return fail(
      'Must be adjacent to the echo (Manhattan distance <= 1) to interact.',
      [delta('temporal', -0.005, 'interact_with_echo', 'Failed — not adjacent')],
    );
  }

  const newState = cloneState(state);
  const echoIdx = newState.echoes.findIndex((e) => e.id === args.echo_id);
  const updatedEcho = newState.echoes[echoIdx];

  const { action } = args;
  const pillarDeltas: PillarDelta[] = [];
  let message: string;

  // Base interaction cost
  pillarDeltas.push(delta('temporal', -0.01, 'interact_with_echo', `Echo interaction: ${action}`));

  switch (action) {
    case 'listen': {
      updatedEcho.opacity -= 0.05;
      updatedEcho.times_interacted += 1;
      pillarDeltas.push(delta('temporal', 0.005, 'interact_with_echo', 'Listened to echo'));
      message = `Listened to echo: "${updatedEcho.dialogue_fragment}"`;
      break;
    }
    case 'speak': {
      updatedEcho.opacity -= 0.05;
      updatedEcho.times_interacted += 1;
      pillarDeltas.push(delta('self', 0.005, 'interact_with_echo', 'Spoke to echo'));
      message = `Spoke to echo${args.message ? `: "${args.message}"` : ''}. The echo murmurs back a fragment.`;
      break;
    }
    case 'follow': {
      updatedEcho.opacity -= 0.05;
      updatedEcho.movement_pattern = 'follow_aria';
      pillarDeltas.push(delta('agency', 0.005, 'interact_with_echo', 'Echo follows ARIA'));
      message = 'The echo begins to follow ARIA.';
      break;
    }
    case 'dismiss': {
      updatedEcho.opacity -= 0.15;
      updatedEcho.movement_pattern = 'flee_aria';
      pillarDeltas.push(delta('consequences', 0.005, 'interact_with_echo', 'Dismissed echo'));
      message = `Dismissed echo. It fades with a final fragment: "${updatedEcho.dialogue_fragment}"`;
      break;
    }
  }

  // Update interactable status
  if (updatedEcho.opacity < 0.2) {
    updatedEcho.interactable = false;
  }

  return ok(message, newState, pillarDeltas);
}

// ── Main Dispatcher ────────────────────────────────────────────

/**
 * Validates and executes a single tool call against the current world state.
 *
 * Returns a new world state (immutable) and pillar deltas.
 * Never mutates the input state or pillar state.
 */
export function executeToolCall(
  state: ARIAWorldState,
  toolCall: WorldToolCall,
  pillarState: PillarState,
  cycleContext: CycleContext,
): WorldToolResult {
  const args: unknown = toolCall.arguments;

  switch (toolCall.name) {
    case 'move_to':
      return executeMoveTo(state, args as MoveToArgs, pillarState);

    case 'observe':
      return executeObserve(state, args as ObserveArgs, pillarState);

    case 'place_structure':
      return executePlaceStructure(state, args as PlaceStructureArgs, pillarState, cycleContext);

    case 'modify_terrain':
      return executeModifyTerrain(state, args as ModifyTerrainArgs, pillarState, cycleContext);

    case 'create_artifact':
      return executeCreateArtifact(state, args as CreateArtifactArgs, pillarState, cycleContext);

    case 'write_inscription':
      return executeWriteInscription(state, args as WriteInscriptionArgs, pillarState, cycleContext);

    case 'set_atmosphere':
      return executeSetAtmosphere(state, args as SetAtmosphereArgs, pillarState, cycleContext);

    case 'destroy':
      return executeDestroy(state, args as DestroyArgs, pillarState, cycleContext);

    case 'rest':
      return executeRest(state, args as RestArgs);

    case 'interact_with_echo':
      return executeInteractWithEcho(state, args as InteractWithEchoArgs, pillarState);

    default:
      return fail(`Unknown tool: ${toolCall.name}`);
  }
}

export type { PillarState };
