/**
 * ARIA World Builder — World Orchestrator
 *
 * Main controller that ties together all World Builder systems into
 * a single lifecycle: world creation/loading, heartbeat-driven
 * perception-decision-action cycles, tool execution, state persistence,
 * death detection, and generational inheritance.
 *
 * This is the entry point for the ARIA World Builder.
 */

import type { GenerationId, Timestamp } from '@/types/common';
import { createId, createTimestamp } from '@/types/common';
import type { PillarState, PillarValue, CompassState } from '@/features/consciousness/types/compass.types';
import type { DeathCause } from '@/features/lifecycle/types/lifecycle.types';
import type {
  ARIACycleResponse,
  ARIAWorldState,
  PillarDelta,
  Position,
  SubconsciousSignal,
  TreeType,
  VisitorAction,
  VisitorFootprint,
} from '../types/world.types';
import type { CycleRecord, WorldStorage } from '../storage/world-storage';
import { createWorldStorage } from '../storage/world-storage';
import { createWorld } from './world-generator';
import { executeToolCall, type CycleContext } from './tool-executor';
import { buildPerceptionPrompt, type GenerationLegacy, type PromptContext } from './prompt-builder';
import {
  OllamaWorldClient,
  WorldHeartbeat,
  OllamaError,
  type HeartbeatStats,
  type IntervalHint,
} from './ollama-client';
// IMPRINT_HISTORY_WINDOW mirrors the constant in environmental-imprint-service.
// Duplicated here to avoid importing a server-only module into the client bundle.
const IMPRINT_HISTORY_WINDOW = 20;

type ImprintCallback = (
  state: ARIAWorldState,
  positionHistory: Position[],
  avgEnergy: number,
  cycleNumber: number,
) => Promise<void>;

// ── Configuration ────────────────────────────────────────────────

export interface WorldOrchestratorConfig {
  ollamaBaseUrl?: string;
  ollamaModel?: string;
  heartbeatIntervalMs?: number;
  autoStart?: boolean;
  /** Server-only: environmental imprinting callback. Not passed on the client. */
  imprintCallback?: ImprintCallback;
}

// ── Event System ─────────────────────────────────────────────────

export type WorldEvent =
  | { type: 'cycle_complete'; cycle: number; response: ARIACycleResponse; newState: ARIAWorldState }
  | { type: 'cycle_error'; cycle: number; error: Error }
  | { type: 'world_created'; state: ARIAWorldState }
  | { type: 'world_loaded'; state: ARIAWorldState }
  | { type: 'aria_died'; cause: string; generation: number }
  | { type: 'heartbeat_paused'; reason: string }
  | { type: 'connection_lost' }
  | { type: 'connection_restored' };

export type WorldEventListener = (event: WorldEvent) => void;

// ── Stats ────────────────────────────────────────────────────────

export interface OrchestratorStats {
  worldAge: number;
  generationNumber: number;
  totalCycles: number;
  heartbeatStats: HeartbeatStats;
  ollamaConnected: boolean;
}

// ── Constants ────────────────────────────────────────────────────

const CONNECTION_RETRY_MS = 30_000;
const MAX_RECENT_ACTIONS_FOR_PROMPT = 5;

// ── Compass Store Bridge ────────────────────────────────────────
// Read pillars & compass from the REAL consciousness store.
// This ensures the World Builder and Interact tabs share the same ARIA.

import { useCompassStore } from '@/features/consciousness/stores/compass-store';

function readPillarState(): PillarState {
  return useCompassStore.getState().pillars;
}

function readCompassState(): CompassState {
  return useCompassStore.getState().compass;
}

function writePillarDelta(key: string, delta: number): void {
  useCompassStore.getState().updatePillar(key, delta);
}

// ── WorldOrchestrator ────────────────────────────────────────────

export class WorldOrchestrator {
  // ── Dependencies ────────────────────────────────────────────
  private readonly storage: WorldStorage;
  private readonly ollamaClient: OllamaWorldClient;
  private readonly heartbeat: WorldHeartbeat;
  private readonly config: Required<Omit<WorldOrchestratorConfig, 'imprintCallback'>> & { imprintCallback?: ImprintCallback };

  // ── State ───────────────────────────────────────────────────
  private worldState: ARIAWorldState | null = null;
  private cycleContext: CycleContext = {
    current_cycle: 0,
    structures_built_this_cycle: 0,
    last_artifact_cycle: 0,
    consecutive_weather_cycles: 0,
  };
  private activeSignals: SubconsciousSignal[] = [];

  /**
   * Ring buffer of recent ARIA positions for environmental imprinting.
   * Capped at IMPRINT_HISTORY_WINDOW * 2 to bound memory usage.
   */
  private positionHistory: Position[] = [];

  /** Read pillars from the shared consciousness store. */
  private get pillarState(): PillarState {
    return readPillarState();
  }

  /** Read compass from the shared consciousness store. */
  private get compassState(): CompassState {
    return readCompassState();
  }

  private ollamaConnected = false;
  private connectionRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;
  private destroyed = false;

  // ── Event listeners ─────────────────────────────────────────
  private listeners: WorldEventListener[] = [];

  constructor(config: WorldOrchestratorConfig = {}) {
    this.config = {
      ollamaBaseUrl: config.ollamaBaseUrl ?? '/api',
      ollamaModel: config.ollamaModel ?? 'qwen/qwen3.5-9b',
      heartbeatIntervalMs: config.heartbeatIntervalMs ?? 45_000,
      autoStart: config.autoStart ?? false,
    };

    this.storage = createWorldStorage();

    this.ollamaClient = new OllamaWorldClient({
      baseUrl: this.config.ollamaBaseUrl,
      model: this.config.ollamaModel,
    });

    this.heartbeat = new WorldHeartbeat(this.ollamaClient, {
      intervalMs: this.config.heartbeatIntervalMs,
    });
  }

  // ── Lifecycle ──────────────────────────────────────────────────

  /**
   * Initialize the orchestrator: storage, Ollama connection check,
   * and load or create the world. Does NOT start the heartbeat.
   */
  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.destroyed) throw new Error('Orchestrator has been destroyed.');

    // 1. Init storage
    await this.storage.init();

    // 2. Check Ollama connectivity (non-blocking — don't crash)
    this.ollamaConnected = await this.ollamaClient.ping();

    if (!this.ollamaConnected) {
      console.warn(
        '[WorldOrchestrator] Ollama is not reachable. World can be viewed but not advanced.',
      );
    }

    // 3. Load existing world or create a new one
    const existingWorld = await this.storage.loadLatestWorldState();

    if (existingWorld) {
      this.worldState = existingWorld;
      this.cycleContext.current_cycle = existingWorld.metadata.world_age_cycles;
      this.emit({ type: 'world_loaded', state: existingWorld });
    } else {
      const seed = Math.floor(Math.random() * 2147483647);
      this.worldState = await this.createNewWorld(seed);
    }

    this.initialized = true;

    // 4. Auto-start if configured and connected
    if (this.config.autoStart && this.ollamaConnected) {
      await this.start();
    }
  }

  /**
   * Start the heartbeat loop. Requires init() to have been called.
   */
  async start(): Promise<void> {
    this.requireInit();

    if (!this.ollamaConnected) {
      console.warn('[WorldOrchestrator] Cannot start — Ollama not connected. Starting retry loop.');
      this.startConnectionRetry();
      return;
    }

    this.heartbeat.start(
      async () => this.runCycle(),
      (consecutiveErrors, lastError) => {
        this.emit({
          type: 'heartbeat_paused',
          reason: `${consecutiveErrors} consecutive errors: ${lastError.message}`,
        });
      },
    );
  }

  /** Stop the heartbeat. World state is preserved. */
  stop(): void {
    this.heartbeat.stop();
    this.clearConnectionRetry();
  }

  /** Full cleanup: stop heartbeat, close storage, clear timers. */
  destroy(): void {
    this.stop();
    this.storage.close();
    this.listeners = [];
    this.worldState = null;
    this.destroyed = true;
    this.initialized = false;
  }

  // ── World Management ───────────────────────────────────────────

  /**
   * Create a brand new world from scratch (or inherited from a dead generation).
   */
  async createNewWorld(seed?: number, inheritedWorld?: ARIAWorldState): Promise<ARIAWorldState> {
    // No requireInit — this is called BY init() before initialized is set

    const generationNumber = inheritedWorld
      ? inheritedWorld.metadata.generation_number + 1
      : 1;

    const generationId = createId<'GenerationId'>(crypto.randomUUID());
    const effectiveSeed = seed ?? Math.floor(Math.random() * 2147483647);

    const newWorld = createWorld({
      generationId,
      generationNumber,
      seed: effectiveSeed,
      inheritedWorld,
    });

    // Reset internal state for new generation
    this.worldState = newWorld;
    // Only reset pillars on generational death (inheritedWorld means ARIA died)
    if (inheritedWorld) {
      useCompassStore.getState().reset();
    }
    this.cycleContext = {
      current_cycle: 0,
      structures_built_this_cycle: 0,
      last_artifact_cycle: 0,
      consecutive_weather_cycles: 0,
    };
    this.activeSignals = [];
    this.positionHistory = [];

    // Persist
    await this.storage.saveWorldState(newWorld);

    this.emit({ type: 'world_created', state: newWorld });
    return newWorld;
  }

  /**
   * Load the most recent world from storage.
   */
  async loadWorld(): Promise<ARIAWorldState | null> {
    const state = await this.storage.loadLatestWorldState();
    if (state) {
      this.worldState = state;
      this.cycleContext.current_cycle = state.metadata.world_age_cycles;
      this.emit({ type: 'world_loaded', state });
    }
    return state;
  }

  /** Get the current world state (may be null before init). */
  getCurrentState(): ARIAWorldState | null {
    return this.worldState;
  }

  // ── Manual Actions ─────────────────────────────────────────────

  /**
   * Manually trigger one decision cycle.
   * Useful for testing or step-by-step debugging.
   */
  async triggerCycle(): Promise<void> {
    this.requireInit();

    if (!this.ollamaConnected) {
      throw new Error('Cannot trigger cycle — Ollama not connected.');
    }

    await this.runCycle();
  }

  // ── Visitor Actions ────────────────────────────────────────────

  /**
   * Register a visitor action in the world.
   * Footprints become visible to ARIA when within observation range.
   */
  async visitWorld(
    action: string,
    position: Position,
    content?: Record<string, unknown>,
  ): Promise<void> {
    this.requireInit();
    if (!this.worldState) return;

    const footprint: VisitorFootprint = {
      id: createId<'FootprintId'>(crypto.randomUUID()),
      action: action as VisitorAction,
      position: { ...position },
      content: {
        message: (content?.message as string) ?? null,
        tree_type: (content?.tree_type as TreeType) ?? null,
      },
      visitor_id: crypto.randomUUID().slice(0, 8),
      created_at: createTimestamp(),
      visible_to_aria: false,
    };

    this.worldState.visitor_footprints.push(footprint);
    await this.storage.saveFootprint(footprint);
    await this.storage.saveWorldState(this.worldState);
  }

  // ── Event System ───────────────────────────────────────────────

  /** Subscribe to world events. Returns an unsubscribe function. */
  on(listener: WorldEventListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  // ── Status ─────────────────────────────────────────────────────

  getStats(): OrchestratorStats {
    return {
      worldAge: this.worldState?.metadata.world_age_cycles ?? 0,
      generationNumber: this.worldState?.metadata.generation_number ?? 0,
      totalCycles: this.cycleContext.current_cycle,
      heartbeatStats: this.heartbeat.getStats(),
      ollamaConnected: this.ollamaConnected,
    };
  }

  isRunning(): boolean {
    return this.heartbeat.isRunning();
  }

  isConnected(): boolean {
    return this.ollamaConnected;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  // ── Core Cycle Logic ───────────────────────────────────────────

  /**
   * The main decision cycle. Called by the heartbeat or manually.
   *
   * Flow:
   * 1. Build perception prompt from current state
   * 2. Send to Ollama
   * 3. Parse response into ARIACycleResponse
   * 4. Execute each tool call
   * 5. Apply pillar deltas
   * 6. Save state + cycle record
   * 7. Emit events
   * 8. Check death conditions
   */
  private async runCycle(): Promise<IntervalHint> {
    if (!this.worldState) {
      throw new Error('No world state — call init() first.');
    }

    const cycleNumber = this.cycleContext.current_cycle + 1;

    // Reset per-cycle counters
    this.cycleContext.structures_built_this_cycle = 0;

    try {
      // 1. Fetch recent cycle history for prompt context
      const recentActions = await this.getRecentActions();

      // 2. Build generation legacy if this is an inherited world
      const generationLegacy = this.buildGenerationLegacy();

      // 3. Assemble prompt context
      const promptContext: PromptContext = {
        worldState: this.worldState,
        pillarState: this.pillarState,
        compassState: this.compassState,
        signals: this.activeSignals,
        recentActions,
        generationLegacy,
      };

      // 4. Build prompt messages
      const messages = buildPerceptionPrompt(promptContext);

      // 5. Send to Ollama and get ARIA's response
      const response = await this.ollamaClient.chat(messages);

      // 6. Execute each tool call and accumulate state changes
      let currentState = this.worldState;
      const allPillarDeltas: PillarDelta[] = [];

      for (const toolCall of response.tool_calls) {
        const result = executeToolCall(
          currentState,
          toolCall,
          this.pillarState,
          this.cycleContext,
        );

        if (result.success && result.world_state_delta) {
          currentState = result.world_state_delta as ARIAWorldState;
        }

        if (result.pillar_deltas) {
          allPillarDeltas.push(...result.pillar_deltas);
        }

        // Track structures built this cycle for limit enforcement
        if (toolCall.name === 'place_structure' && result.success) {
          this.cycleContext.structures_built_this_cycle++;
        }

        // Track last artifact cycle
        if (toolCall.name === 'create_artifact' && result.success) {
          this.cycleContext.last_artifact_cycle = cycleNumber;
        }
      }

      // 7. Apply pillar deltas
      this.applyPillarDeltas(allPillarDeltas);

      // 8. Update world metadata
      currentState.metadata.world_age_cycles = cycleNumber;
      currentState.metadata.total_cycles_elapsed = cycleNumber;
      currentState.metadata.last_cycle_at = createTimestamp();
      currentState.metadata.lifecycle_phase = this.computeLifecyclePhase(cycleNumber);

      // 9. Track subconscious signals for next cycle
      if (response.subconscious_signal) {
        this.activeSignals = [response.subconscious_signal];
      } else {
        // Decay existing signals
        this.activeSignals = this.activeSignals
          .map((s) => ({ ...s, intensity: s.intensity * 0.8 }))
          .filter((s) => s.intensity > 0.1);
      }

      // 10. Update cycle context
      this.cycleContext.current_cycle = cycleNumber;
      this.cycleContext.consecutive_weather_cycles =
        currentState.atmosphere.consecutive_weather_cycles;

      // 10b. Track position history for environmental imprinting
      this.positionHistory.push({ ...currentState.aria_position });
      const maxHistory = IMPRINT_HISTORY_WINDOW * 2;
      if (this.positionHistory.length > maxHistory) {
        this.positionHistory = this.positionHistory.slice(-maxHistory);
      }

      // 10c. Environmental imprinting — world → memory feedback (server-only)
      if (this.config.imprintCallback) {
        const avgEnergy = this.computeAverageEnergy();
        this.config.imprintCallback(currentState, this.positionHistory, avgEnergy, cycleNumber)
          .catch((err) => {
            console.warn('[WorldOrchestrator] Environmental imprint failed:', err);
          });
      }

      // 11. Persist state
      this.worldState = currentState;
      await this.storage.saveWorldState(currentState);

      // 12. Save cycle record
      const cycleRecord: CycleRecord = {
        cycle_number: cycleNumber,
        generation_id: currentState.metadata.generation_id,
        timestamp: createTimestamp(),
        aria_position: { ...currentState.aria_position },
        tool_calls: response.tool_calls,
        internal_thought: response.internal_thought,
        pillar_snapshot: this.snapshotPillars(),
        subconscious_signal: response.subconscious_signal,
      };
      await this.storage.saveCycleRecord(cycleRecord);

      // 13. Emit cycle complete
      this.emit({
        type: 'cycle_complete',
        cycle: cycleNumber,
        response,
        newState: currentState,
      });

      // 14. Check death conditions
      const deathCause = this.checkDeathConditions();
      if (deathCause) {
        await this.handleDeath(deathCause);
      }

      // 15. Return interval hint based on ARIA's last action
      return this.computeIntervalHint(response);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));

      // Check for connection loss
      if (error instanceof OllamaError && error.kind === 'connection_refused') {
        this.ollamaConnected = false;
        this.heartbeat.pause();
        this.emit({ type: 'connection_lost' });
        this.startConnectionRetry();
      }

      this.emit({ type: 'cycle_error', cycle: cycleNumber, error: err });

      console.error(`[WorldOrchestrator] Cycle ${cycleNumber} failed:`, err.message);

      // Return normal hint — the heartbeat's own error handling will manage retries
      return 'normal';
    }
  }

  // ── Pillar Management (MVP) ────────────────────────────────────

  /**
   * Apply accumulated pillar deltas via the shared compass store.
   * This ensures both tabs see the same pillar values.
   */
  private applyPillarDeltas(deltas: PillarDelta[]): void {
    for (const d of deltas) {
      writePillarDelta(d.pillar, d.delta);
    }
  }

  /** Snapshot current pillar values as a flat record for cycle history. */
  private snapshotPillars(): Record<string, number> {
    const snapshot: Record<string, number> = {};
    for (const [key, value] of Object.entries(this.pillarState)) {
      if (typeof value === 'object' && 'current' in value) {
        snapshot[key] = value.current;
      }
    }
    return snapshot;
  }

  /**
   * Compute the average pillar value (0–1) as a proxy for ARIA's
   * overall energy state at imprint time.
   */
  private computeAverageEnergy(): number {
    const pillars = this.pillarState;
    const values: number[] = [];
    for (const value of Object.values(pillars)) {
      if (typeof value === 'object' && value !== null && 'current' in value) {
        values.push((value as { current: number }).current);
      }
    }
    if (values.length === 0) return 0.5;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  // ── Death Detection ────────────────────────────────────────────

  /**
   * Check MVP death conditions:
   * - inertia >= 0.95 -> 'inertia_terminal'
   * - coherence <= 0.1 -> 'dissolution'
   */
  private checkDeathConditions(): DeathCause | null {
    if (this.compassState.inertia >= 0.95) {
      return 'inertia_terminal';
    }

    if (this.compassState.coherence <= 0.1) {
      return 'dissolution';
    }

    return null;
  }

  /**
   * Handle ARIA's death: save final state, create inherited world,
   * reset cycle context, emit event.
   */
  private async handleDeath(cause: DeathCause): Promise<void> {
    if (!this.worldState) return;

    const generation = this.worldState.metadata.generation_number;

    // Stop heartbeat during transition
    this.heartbeat.pause();

    // Emit death event
    this.emit({
      type: 'aria_died',
      cause,
      generation,
    });

    // Record cause of death in metadata before inheritance
    this.worldState.metadata.cause_of_ancestor_death = cause;

    // Save final state of the dying generation
    await this.storage.saveWorldState(this.worldState);

    // Create inherited world for the next generation
    const newSeed = Math.floor(Math.random() * 2147483647);
    await this.createNewWorld(newSeed, this.worldState);

    // Resume heartbeat if connected
    if (this.ollamaConnected) {
      this.heartbeat.resume();
    }
  }

  // ── Lifecycle Phase Computation ────────────────────────────────

  /**
   * Determine lifecycle phase based on world age.
   * Birth: 0-50, Growth: 51-200, Senescence: 201-350, Dying: 350+
   */
  private computeLifecyclePhase(
    cycle: number,
  ): 'birth' | 'growth' | 'senescence' | 'dying' {
    if (cycle <= 50) return 'birth';
    if (cycle <= 200) return 'growth';
    if (cycle <= 350) return 'senescence';
    return 'dying';
  }

  // ── Generation Legacy ──────────────────────────────────────────

  private buildGenerationLegacy(): GenerationLegacy | undefined {
    if (!this.worldState) return undefined;

    const { metadata } = this.worldState;
    if (!metadata.parent_generation_id) return undefined;

    const inheritedStructures = this.worldState.structures.filter((s) => s.inherited);
    const inheritedArtifacts = this.worldState.artifacts.filter((a) => a.inherited);

    return {
      parent_generation_number: metadata.generation_number - 1,
      cause_of_death: metadata.cause_of_ancestor_death ?? 'unknown',
      inherited_structures_count: inheritedStructures.length,
      inherited_artifacts_count: inheritedArtifacts.length,
      summary: `Generation #${metadata.generation_number - 1} died of ${metadata.cause_of_ancestor_death ?? 'unknown causes'}. ${inheritedStructures.length} structures and ${inheritedArtifacts.length} artifacts were inherited.`,
    };
  }

  // ── Recent Actions ─────────────────────────────────────────────

  private async getRecentActions(): Promise<CycleRecord[]> {
    if (!this.worldState) return [];

    const history = await this.storage.getCycleHistory(
      this.worldState.metadata.generation_id,
      { limit: MAX_RECENT_ACTIONS_FOR_PROMPT },
    );

    // Return in reverse chronological order (most recent first)
    return history.reverse();
  }

  // ── Interval Hint ──────────────────────────────────────────────

  /**
   * Determine the interval hint based on ARIA's last response.
   * If ARIA rested, slow down. If no meaningful tool calls, go idle.
   */
  private computeIntervalHint(response: ARIACycleResponse): IntervalHint {
    const hasRest = response.tool_calls.some((tc) => tc.name === 'rest');
    const hasOnlyRest =
      response.tool_calls.length === 1 && response.tool_calls[0].name === 'rest';

    if (hasOnlyRest) return 'rest';
    if (hasRest) return 'normal';
    return 'normal';
  }

  // ── Connection Retry ───────────────────────────────────────────

  private startConnectionRetry(): void {
    this.clearConnectionRetry();

    this.connectionRetryTimer = setInterval(async () => {
      const reachable = await this.ollamaClient.ping();

      if (reachable) {
        this.ollamaConnected = true;
        this.clearConnectionRetry();
        this.emit({ type: 'connection_restored' });

        // Resume heartbeat if it was paused due to disconnection
        if (this.heartbeat.getState() === 'paused') {
          this.heartbeat.resume();
        } else if (this.heartbeat.getState() === 'stopped' && this.worldState) {
          await this.start();
        }
      }
    }, CONNECTION_RETRY_MS);
  }

  private clearConnectionRetry(): void {
    if (this.connectionRetryTimer !== null) {
      clearInterval(this.connectionRetryTimer);
      this.connectionRetryTimer = null;
    }
  }

  // ── Event Emission ─────────────────────────────────────────────

  private emit(event: WorldEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[WorldOrchestrator] Event listener threw:', error);
      }
    }
  }

  // ── Guards ─────────────────────────────────────────────────────

  private requireInit(): void {
    if (this.destroyed) {
      throw new Error('Orchestrator has been destroyed.');
    }
    if (!this.initialized) {
      throw new Error('Orchestrator not initialized. Call init() first.');
    }
  }
}

// ── Utilities ────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
