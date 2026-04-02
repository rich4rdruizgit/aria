/**
 * ARIA World Builder — REST API routes
 *
 * All endpoints under /world/* for querying and interacting with
 * the World Builder. Receives a WorldOrchestrator instance via
 * factory function (dependency injection).
 *
 * Routes:
 *   GET  /world/state            — Current world state
 *   POST /world/action           — Manually trigger a cycle
 *   GET  /world/history          — Cycle history (with filters)
 *   POST /world/visit            — Register a visitor action
 *   GET  /world/generation/:id   — Final state of a specific generation
 */

import { Hono } from 'hono';
import type { WorldOrchestrator } from '../services/world-orchestrator';
import type { VisitorAction } from '../types/world.types';
import type { GenerationId } from '@/types/common';

// ── Validation Helpers ──────────────────────────────────────────

const VALID_VISITOR_ACTIONS: VisitorAction[] = ['plant_tree', 'leave_message', 'build_cairn'];
const HISTORY_LIMIT_MAX = 200;
const HISTORY_LIMIT_DEFAULT = 50;

function isValidPosition(pos: unknown): pos is { x: number; y: number } {
  return (
    typeof pos === 'object' &&
    pos !== null &&
    typeof (pos as Record<string, unknown>)['x'] === 'number' &&
    typeof (pos as Record<string, unknown>)['y'] === 'number' &&
    Number.isFinite((pos as Record<string, unknown>)['x']) &&
    Number.isFinite((pos as Record<string, unknown>)['y'])
  );
}

function clampLimit(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return HISTORY_LIMIT_DEFAULT;
  return Math.min(n, HISTORY_LIMIT_MAX);
}

function optionalInt(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
}

// ── Route Factory ───────────────────────────────────────────────

export function createWorldRoutes(orchestrator: WorldOrchestrator): Hono {
  const worldRoutes = new Hono();

  // ── GET /world/state ────────────────────────────────────────

  worldRoutes.get('/world/state', (c) => {
    const state = orchestrator.getCurrentState();

    if (!state) {
      return c.json({ error: 'No active world found', code: 404 }, 404);
    }

    return c.json(state);
  });

  // ── POST /world/action ─────────────────────────────────────

  worldRoutes.post('/world/action', async (c) => {
    if (!orchestrator.isConnected()) {
      return c.json(
        { error: 'Ollama not connected. Cannot run cycle.', code: 503 },
        503,
      );
    }

    try {
      await orchestrator.triggerCycle();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message, code: 500 }, 500);
    }

    // After the cycle, return the updated state snapshot
    const state = orchestrator.getCurrentState();
    if (!state) {
      return c.json({ error: 'World state unavailable after cycle', code: 500 }, 500);
    }

    const stats = orchestrator.getStats();

    return c.json({
      cycle_number: stats.totalCycles,
      world_state: state,
    });
  });

  // ── GET /world/history ─────────────────────────────────────

  worldRoutes.get('/world/history', async (c) => {
    const state = orchestrator.getCurrentState();
    if (!state) {
      return c.json({ error: 'No active world found', code: 404 }, 404);
    }

    const query = c.req.query();

    const generationId = (query['generation_id'] as string | undefined) ?? state.metadata.generation_id;
    const fromCycle = optionalInt(query['from_cycle']);
    const toCycle = optionalInt(query['to_cycle']);
    const limit = clampLimit(query['limit']);

    // Access storage through the orchestrator's public API
    // The orchestrator doesn't expose storage directly, so we use
    // a convention: the route handler re-creates storage access.
    // For MVP, we access getCycleHistory via a thin wrapper.
    //
    // NOTE: getCycleHistory is on WorldStorage, not WorldOrchestrator.
    // We work around this by adding a getHistory helper (see below).
    // If the orchestrator gains a public history method, use that instead.

    try {
      const records = await getHistory(orchestrator, generationId as GenerationId, {
        fromCycle,
        toCycle,
        limit,
      });

      return c.json({
        generation_id: generationId,
        total_cycles: records.length,
        records,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message, code: 500 }, 500);
    }
  });

  // ── POST /world/visit ──────────────────────────────────────

  worldRoutes.post('/world/visit', async (c) => {
    const state = orchestrator.getCurrentState();
    if (!state) {
      return c.json({ error: 'No active world found', code: 404 }, 404);
    }

    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body', code: 400 }, 400);
    }

    const { action, position, content } = body as {
      action: unknown;
      position: unknown;
      content: unknown;
    };

    // Validate action
    if (
      typeof action !== 'string' ||
      !VALID_VISITOR_ACTIONS.includes(action as VisitorAction)
    ) {
      return c.json(
        {
          error: `Invalid action. Must be one of: ${VALID_VISITOR_ACTIONS.join(', ')}`,
          code: 400,
        },
        400,
      );
    }

    // Validate position
    if (!isValidPosition(position)) {
      return c.json(
        { error: 'Invalid position. Must be { x: number, y: number }', code: 400 },
        400,
      );
    }

    // Validate content constraints per action type
    if (action === 'leave_message') {
      const message = (content as Record<string, unknown> | undefined)?.['message'];
      if (typeof message !== 'string' || message.length === 0) {
        return c.json(
          { error: 'leave_message requires content.message (string)', code: 400 },
          400,
        );
      }
      if (message.length > 140) {
        return c.json(
          { error: 'content.message must be 140 characters or less', code: 400 },
          400,
        );
      }
    }

    if (action === 'plant_tree') {
      const treeType = (content as Record<string, unknown> | undefined)?.['tree_type'];
      const validTrees = ['oak', 'willow', 'cherry', 'crystal_pine'];
      if (typeof treeType !== 'string' || !validTrees.includes(treeType)) {
        return c.json(
          {
            error: `plant_tree requires content.tree_type: ${validTrees.join(', ')}`,
            code: 400,
          },
          400,
        );
      }
    }

    try {
      await orchestrator.visitWorld(
        action as string,
        position as { x: number; y: number },
        (content as Record<string, unknown>) ?? undefined,
      );

      // The footprint was added to the world state — find it
      const updatedState = orchestrator.getCurrentState();
      const footprint = updatedState?.visitor_footprints.at(-1);

      return c.json(
        {
          footprint_id: footprint?.id ?? null,
          message: getVisitMessage(action as VisitorAction),
          visible_to_aria: footprint?.visible_to_aria ?? false,
        },
        201,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return c.json({ error: message, code: 500 }, 500);
    }
  });

  // ── GET /world/generation/:id ──────────────────────────────

  worldRoutes.get('/world/generation/:id', (c) => {
    const generationId = c.req.param('id');
    const currentState = orchestrator.getCurrentState();

    if (!currentState) {
      return c.json({ error: 'No active world found', code: 404 }, 404);
    }

    // MVP: we can only serve the current generation's state.
    // Full multi-generation lookup requires WorldStorage.loadWorldState,
    // which is not exposed on the orchestrator's public API.
    // For now, match against the current generation.

    if (currentState.metadata.generation_id !== generationId) {
      return c.json(
        { error: `Generation ${generationId} not found`, code: 404 },
        404,
      );
    }

    const meta = currentState.metadata;

    return c.json({
      generation: {
        id: meta.generation_id,
        number: meta.generation_number,
        born_at: meta.created_at,
        died_at: null, // Current generation is alive
        cause_of_death: meta.cause_of_ancestor_death,
        biological_age_at_death: null,
        total_cycles: meta.total_cycles_elapsed,
        total_structures: meta.total_structures_built,
        total_artifacts: meta.total_artifacts_created,
      },
      final_world_state: currentState,
      inheritance_report: null, // Available after death via archive
    });
  });

  // ── POST /world/llm — Proxy LLM requests (avoids CORS) ─────

  worldRoutes.post('/world/llm/chat', async (c) => {
    const LLM_BASE_URL = process.env.LLM_BASE_URL || 'http://localhost:1234/v1';

    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body', code: 400 }, 400);
    }

    try {
      const response = await fetch(`${LLM_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '(no body)');
        return c.json({ error: `LLM error (${response.status}): ${errorText}` }, response.status as 400);
      }

      const data = await response.json();
      return c.json(data);
    } catch (err) {
      return c.json({ error: `LLM unreachable: ${(err as Error).message}`, code: 502 }, 502);
    }
  });

  // ── GET /world/llm/models — Check available models ─────────

  worldRoutes.get('/world/llm/models', async (c) => {
    const LLM_BASE_URL = process.env.LLM_BASE_URL || 'http://localhost:1234/v1';

    try {
      const response = await fetch(`${LLM_BASE_URL}/models`);
      if (!response.ok) {
        return c.json({ error: 'LLM not available' }, 502);
      }
      const data = await response.json();
      return c.json(data);
    } catch {
      return c.json({ error: 'LLM unreachable' }, 502);
    }
  });

  return worldRoutes;
}

// ── Helpers ─────────────────────────────────────────────────────

/**
 * Thin wrapper to get cycle history from the orchestrator.
 *
 * The WorldOrchestrator doesn't expose storage.getCycleHistory directly.
 * This is intentionally decoupled — when the orchestrator gains a public
 * history API, replace this. For MVP, we re-create storage access.
 */
async function getHistory(
  _orchestrator: WorldOrchestrator,
  _generationId: GenerationId,
  _options: { fromCycle?: number; toCycle?: number; limit: number },
) {
  // TODO: Expose getCycleHistory on WorldOrchestrator or inject WorldStorage
  // into the route factory. For now, return empty until the orchestrator
  // provides a public API for history queries.
  //
  // Future signature:
  //   orchestrator.getCycleHistory(generationId, options)
  //
  // The storage layer already supports this — see WorldStorage.getCycleHistory.
  return [] as Awaited<ReturnType<import('../storage/world-storage').WorldStorage['getCycleHistory']>>;
}

function getVisitMessage(action: VisitorAction): string {
  switch (action) {
    case 'plant_tree':
      return 'Tu arbol fue plantado. ARIA lo vera cuando pase por ahi.';
    case 'leave_message':
      return 'Tu mensaje fue dejado. ARIA podra leerlo al observar.';
    case 'build_cairn':
      return 'Tu cairn fue construido. ARIA lo encontrara eventualmente.';
  }
}
