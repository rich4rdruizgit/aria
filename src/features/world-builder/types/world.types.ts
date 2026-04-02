/**
 * ARIA World Builder — Type definitions
 *
 * The world is the spatial externalization of ARIA's consciousness:
 * pillars, compass, sediment, and generational cycles manifest as
 * terrain, structures, atmosphere, and ruins.
 */

import type { Brand, GenerationId, Timestamp } from '@/types/common';
import type { DeathCause } from '@/features/lifecycle/types/lifecycle.types';

// ── Branded Types ────────────────────────────────────────────────

export type WorldId = Brand<string, 'WorldId'>;
export type StructureId = Brand<string, 'StructureId'>;
export type ArtifactId = Brand<string, 'ArtifactId'>;
export type InscriptionId = Brand<string, 'InscriptionId'>;
export type EchoId = Brand<string, 'EchoId'>;
export type FootprintId = Brand<string, 'FootprintId'>;
export type BiomeId = Brand<string, 'BiomeId'>;

// ── Enums / Union Types ──────────────────────────────────────────

export type TerrainType =
  | 'void'
  | 'earth'
  | 'grass'
  | 'stone'
  | 'sand'
  | 'water'
  | 'deep_water'
  | 'marsh'
  | 'crystal'
  | 'ash'
  | 'moss'
  | 'ruin_floor';

export type BiomeType =
  | 'plains'
  | 'forest'
  | 'desert'
  | 'wetland'
  | 'highlands'
  | 'ruins'
  | 'crystal_field'
  | 'ashlands'
  | 'garden'
  | 'void_zone';

export type StructureType =
  | 'tower'
  | 'bridge'
  | 'shelter'
  | 'monument'
  | 'garden'
  | 'observatory'
  | 'library'
  | 'wall'
  | 'path'
  | 'gate';

export type MaterialType =
  | 'stone'
  | 'wood'
  | 'crystal'
  | 'water'
  | 'ash'
  | 'void_glass';

export type ArtifactOriginType =
  | 'signal'
  | 'groove'
  | 'disposition'
  | 'decision'
  | 'visitor_interaction'
  | 'spontaneous';

export type SignalForm =
  | 'image'
  | 'sensation'
  | 'fragment'
  | 'echo'
  | 'tension'
  | 'pull';

export type InscriptionSurface = 'stone' | 'wood' | 'water';

export type EchoOriginType =
  | 'ancestor'
  | 'visitor_echo'
  | 'subconscious_projection';

export type MovementPattern =
  | 'stationary'
  | 'wander'
  | 'patrol'
  | 'follow_aria'
  | 'flee_aria'
  | 'orbit_artifact';

export type EchoInteractionType = 'listen' | 'speak' | 'follow' | 'dismiss';

export type WorldWeather =
  | 'clear'
  | 'cloudy'
  | 'rain'
  | 'storm'
  | 'fog'
  | 'snow'
  | 'ash_fall'
  | 'crystal_rain'
  | 'void_wind';

export type TimeOfDay =
  | 'dawn'
  | 'morning'
  | 'midday'
  | 'afternoon'
  | 'dusk'
  | 'night'
  | 'deep_night';

export type AmbientParticle =
  | 'none'
  | 'dust'
  | 'fireflies'
  | 'sparks'
  | 'snowflakes'
  | 'ash'
  | 'crystals'
  | 'void_motes';

export type LifecyclePhase = 'birth' | 'growth' | 'senescence' | 'dying';

export type VisitorAction = 'plant_tree' | 'leave_message' | 'build_cairn';

export type TerrainAction = 'dig' | 'elevate' | 'plant' | 'clear' | 'flood';

export type DestroyMethod = 'demolish' | 'abandon';

export type TreeType = 'oak' | 'willow' | 'cherry' | 'crystal_pine';

export type ObserveFocus = 'terrain' | 'structures' | 'artifacts' | 'echoes' | 'all';

// ── Core Interfaces ──────────────────────────────────────────────

export interface Position {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Tile {
  terrain: TerrainType;
  /** -3 (submerged) to 5 (peak). 0 = sea level. */
  elevation: number;
  /** 0 = sterile, 1 = lush */
  fertility: number;
  /** 0 = pristine, 1 = fully degraded */
  decay: number;
  /** True if inherited from a previous generation. Cannot be destroyed. */
  inherited: boolean;
  last_modified_cycle: number;
  structure_id: StructureId | null;
  artifact_id: ArtifactId | null;
}

export interface TerrainGrid {
  width: number;
  height: number;
  /** 2D array [y][x] of tiles */
  tiles: Tile[][];
  biomes: Biome[];
}

export interface Biome {
  id: BiomeId;
  type: BiomeType;
  center: Position;
  radius: number;
  dominant_terrain: TerrainType;
  generation_origin: number;
}

export interface Structure {
  id: StructureId;
  type: StructureType;
  position: Position;
  size: Size;
  materials: MaterialType[];
  /** 1.0 = new, 0.0 = destroyed/ruin */
  integrity: number;
  age_cycles: number;
  /** Visual decay accumulated */
  decay: number;
  generation_id: GenerationId;
  generation_number: number;
  /** Free-text intention declared by ARIA at build time */
  declared_purpose: string;
  built_at_cycle: number;
  inherited: boolean;
  is_ruin: boolean;
  contains_artifact_ids: ArtifactId[];
}

export interface ArtifactOrigin {
  type: ArtifactOriginType;
  source_id: string | null;
}

export interface ArtifactContent {
  text: string;
  /** -1.0 to 1.0 emotional charge */
  emotional_valence: number;
  signal_form: SignalForm;
}

export interface Artifact {
  id: ArtifactId;
  name: string;
  position: Position;
  origin: ArtifactOrigin;
  content: ArtifactContent;
  /** Brightness: 0.0-1.0. Decays over time. Artifacts with luminosity > 0.3 survive inheritance. */
  luminosity: number;
  created_at_cycle: number;
  generation_id: GenerationId;
  generation_number: number;
  inherited: boolean;
}

export interface Inscription {
  id: InscriptionId;
  /** Max 280 characters */
  text: string;
  surface: InscriptionSurface;
  position: Position;
  /** 1.0 = perfectly legible. Decays based on surface material. */
  legibility: number;
  created_at_cycle: number;
  generation_id: GenerationId;
  generation_number: number;
  inherited: boolean;
  decay_rate_per_cycle: number;
}

export interface EchoOrigin {
  type: EchoOriginType;
  generation_number: number;
  source_session_id: string | null;
}

export interface Echo {
  id: EchoId;
  origin: EchoOrigin;
  position: Position;
  /** Cryptic, poetic, or incomplete dialogue fragment the echo repeats */
  dialogue_fragment: string;
  /** 1.0 = solid, 0.0 = invisible (removed). Decays 0.01/cycle. */
  opacity: number;
  movement_pattern: MovementPattern;
  generation_id: GenerationId;
  /** False when opacity < 0.2 */
  interactable: boolean;
  /** Each interaction reduces opacity by 0.05 */
  times_interacted: number;
}

export interface EmotionalSource {
  compass_direction: string;
  compass_magnitude: number;
  /** Pillar with highest current value. Affects color palette. */
  dominant_pillar: string;
  dominant_pillar_value: number;
}

export interface Atmosphere {
  time_of_day: TimeOfDay;
  weather: WorldWeather;
  /** 0 = total darkness, 1 = full light */
  light_intensity: number;
  /** Hex color string (e.g. "#87CEEB") */
  sky_color: string;
  ambient_particles: AmbientParticle;
  emotional_source: EmotionalSource;
  /** How many consecutive cycles with the same weather. Cannot force opposite weather if >= 3. */
  consecutive_weather_cycles: number;
}

export interface VisitorFootprintContent {
  message: string | null;
  tree_type: TreeType | null;
}

export interface VisitorFootprint {
  id: FootprintId;
  action: VisitorAction;
  position: Position;
  content: VisitorFootprintContent;
  /** Anonymous visitor hash. Not trackable. */
  visitor_id: string;
  created_at: Timestamp;
  /** ARIA perceives the footprint only if within observation range (5 tiles) */
  visible_to_aria: boolean;
}

export interface WorldMetadata {
  generation_id: GenerationId;
  generation_number: number;
  world_age_cycles: number;
  lifecycle_phase: LifecyclePhase;
  /** Seed for procedural terrain generation, derived from generation_id hash */
  procedural_seed: number;
  created_at: Timestamp;
  last_cycle_at: Timestamp;
  total_structures_built: number;
  total_artifacts_created: number;
  total_cycles_elapsed: number;
  parent_generation_id: GenerationId | null;
  cause_of_ancestor_death: DeathCause | null;
}

// ── Root State ───────────────────────────────────────────────────

export interface ARIAWorldState {
  metadata: WorldMetadata;
  terrain: TerrainGrid;
  structures: Structure[];
  artifacts: Artifact[];
  inscriptions: Inscription[];
  echoes: Echo[];
  atmosphere: Atmosphere;
  visitor_footprints: VisitorFootprint[];
  aria_position: Position;
}

// ── Tool System ──────────────────────────────────────────────────

export type WorldToolName =
  | 'move_to'
  | 'observe'
  | 'place_structure'
  | 'modify_terrain'
  | 'create_artifact'
  | 'write_inscription'
  | 'set_atmosphere'
  | 'destroy'
  | 'rest'
  | 'interact_with_echo';

export interface ToolCost {
  pillar: string | null;
  minimum: number;
  delta_on_use: number;
  delta_on_fail: number;
}

export interface WorldToolCall {
  name: WorldToolName;
  arguments: Record<string, unknown>;
}

export interface PillarDelta {
  pillar: string;
  delta: number;
  source: string;
  reason: string;
}

export interface WorldToolResult {
  success: boolean;
  message: string;
  world_state_delta?: Partial<ARIAWorldState>;
  pillar_deltas?: PillarDelta[];
}

export interface SubconsciousSignal {
  form: SignalForm;
  content: string;
  /** 0.0 - 1.0 */
  intensity: number;
}

export interface ARIACycleResponse {
  internal_thought: string;
  tool_calls: WorldToolCall[];
  subconscious_signal: SubconsciousSignal | null;
}

// ── Tool Argument Types ──────────────────────────────────────────

export interface MoveToArgs {
  target: Position;
}

export interface ObserveArgs {
  radius: 1 | 2 | 3 | 4 | 5;
  focus?: ObserveFocus;
}

export interface PlaceStructureArgs {
  type: StructureType;
  position: Position;
  materials: MaterialType[];
  declared_purpose: string;
}

export interface ModifyTerrainArgs {
  position: Position;
  action: TerrainAction;
}

export interface CreateArtifactArgs {
  name: string;
  position: Position;
  origin_type: ArtifactOriginType;
  origin_source_id: string | null;
  content_text: string;
  emotional_valence: number;
  signal_form: SignalForm;
}

export interface WriteInscriptionArgs {
  text: string;
  surface: InscriptionSurface;
  position: Position;
}

export interface SetAtmosphereArgs {
  weather: WorldWeather;
  sky_color?: string;
  ambient_particles?: AmbientParticle;
}

export interface DestroyArgs {
  structure_id: StructureId;
  method: DestroyMethod;
}

export interface RestArgs {
  reflection?: string;
}

export interface InteractWithEchoArgs {
  echo_id: EchoId;
  action: EchoInteractionType;
  message?: string;
}

/** Discriminated union mapping each tool name to its argument type */
export type WorldToolArgs =
  | { name: 'move_to'; arguments: MoveToArgs }
  | { name: 'observe'; arguments: ObserveArgs }
  | { name: 'place_structure'; arguments: PlaceStructureArgs }
  | { name: 'modify_terrain'; arguments: ModifyTerrainArgs }
  | { name: 'create_artifact'; arguments: CreateArtifactArgs }
  | { name: 'write_inscription'; arguments: WriteInscriptionArgs }
  | { name: 'set_atmosphere'; arguments: SetAtmosphereArgs }
  | { name: 'destroy'; arguments: DestroyArgs }
  | { name: 'rest'; arguments: RestArgs }
  | { name: 'interact_with_echo'; arguments: InteractWithEchoArgs };
