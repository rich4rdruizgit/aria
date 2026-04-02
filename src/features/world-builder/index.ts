/**
 * ARIA World Builder — Public API
 */

// ── Types ───────────────────────────────────────────────────────
export type {
  // Branded types
  WorldId,
  StructureId,
  ArtifactId,
  InscriptionId,
  EchoId,
  FootprintId,
  BiomeId,
  // Enums / Union types
  TerrainType,
  BiomeType,
  StructureType,
  MaterialType,
  ArtifactOriginType,
  SignalForm,
  InscriptionSurface,
  EchoOriginType,
  MovementPattern,
  EchoInteractionType,
  WorldWeather,
  TimeOfDay,
  AmbientParticle,
  LifecyclePhase,
  VisitorAction,
  TerrainAction,
  DestroyMethod,
  TreeType,
  ObserveFocus,
  WorldToolName,
  // Core interfaces
  Position,
  Size,
  Tile,
  TerrainGrid,
  Biome,
  Structure,
  Artifact,
  ArtifactOrigin,
  ArtifactContent,
  Inscription,
  Echo,
  EchoOrigin,
  Atmosphere,
  EmotionalSource,
  VisitorFootprint,
  VisitorFootprintContent,
  WorldMetadata,
  ARIAWorldState,
  // Tool system
  ToolCost,
  WorldToolCall,
  PillarDelta,
  WorldToolResult,
  SubconsciousSignal,
  ARIACycleResponse,
  // Tool argument types
  MoveToArgs,
  ObserveArgs,
  PlaceStructureArgs,
  ModifyTerrainArgs,
  CreateArtifactArgs,
  WriteInscriptionArgs,
  SetAtmosphereArgs,
  DestroyArgs,
  RestArgs,
  InteractWithEchoArgs,
  WorldToolArgs,
} from './types/world.types';

// ── Storage ─────────────────────────────────────────────────────
export { createWorldStorage } from './storage/world-storage';
export type { WorldStorage, CycleRecord, WorldExport } from './storage/world-storage';

// ── Services: World Generator ───────────────────────────────────
export { createWorld, generateTerrain } from './services/world-generator';
export type { CreateWorldParams } from './services/world-generator';

// ── Services: Tool Executor ─────────────────────────────────────
export { executeToolCall } from './services/tool-executor';
export type { CycleContext } from './services/tool-executor';

// ── Services: Tool Definitions ──────────────────────────────────
export { WORLD_BUILDER_TOOLS } from './services/tool-definitions';
export type { ToolDefinition } from './services/tool-definitions';

// ── Services: Prompt Builder ────────────────────────────────────
export { buildPerceptionPrompt } from './services/prompt-builder';
export type {
  PromptContext,
  GenerationLegacy,
  OllamaMessage,
} from './services/prompt-builder';

// ── Services: Ollama Client ─────────────────────────────────────
export {
  OllamaWorldClient,
  WorldHeartbeat,
  OllamaError,
} from './services/ollama-client';
export type {
  OllamaConfig,
  OllamaErrorKind,
  HeartbeatConfig,
  HeartbeatStats,
  HeartbeatState,
  IntervalHint,
  CycleCallback,
  ErrorPauseCallback,
} from './services/ollama-client';

// ── Services: World Orchestrator ────────────────────────────────
export { WorldOrchestrator } from './services/world-orchestrator';
export type {
  WorldOrchestratorConfig,
  WorldEvent,
  WorldEventListener,
  OrchestratorStats,
} from './services/world-orchestrator';

// ── Services: Decay Engine ──────────────────────────────────────
export { applyDecay, processEndOfCycle } from './services/decay-engine';
export type { BuriedArtifact } from './services/decay-engine';

// ── Renderer ────────────────────────────────────────────────────
export { WorldRenderer } from './renderer/world-renderer';
export type { RendererConfig, CameraState } from './renderer/world-renderer';

// ── Routes ──────────────────────────────────────────────────────
export { createWorldRoutes } from './routes/world-routes';
