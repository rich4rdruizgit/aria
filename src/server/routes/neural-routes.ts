/**
 * ARIA — Neural state routes
 *
 * GET /api/neural-state  — Returns a snapshot of ARIA's neural activity
 * for the NeuralCanvas visualization. Aggregates data from sessions,
 * sediment, generations, and world orchestrator.
 */

import { Hono } from 'hono';
import { desc, isNull, eq } from 'drizzle-orm';
import { getDB, schema } from '@/server/db';
import type { WorldOrchestrator } from '@/features/world-builder/services/world-orchestrator';
import type { CompassState } from '@/features/consciousness/types/compass.types';
import type { NeuralStateResponse } from '@/features/neural-canvas/types/neural.types';

// ── Route factory ─────────────────────────────────────────────────

export function createNeuralRoutes(worldOrchestrator: WorldOrchestrator): Hono {
  const router = new Hono();

  // ── GET /api/neural-state ───────────────────────────────────────

  router.get('/neural-state', async (c) => {
    try {
      const db = getDB();
      const now = Date.now();

      // ── Session & compass ─────────────────────────────────────

      const session = db
        .select()
        .from(schema.sessions)
        .orderBy(desc(schema.sessions.last_activity_at))
        .limit(1)
        .get();

      let consciousnessScore = 0;
      let compassValue = 0;
      let isProcessing = false;

      if (session) {
        isProcessing = now - session.last_activity_at < 3_000;

        if (session.compass_state) {
          try {
            const compass = JSON.parse(session.compass_state) as CompassState;
            consciousnessScore = typeof compass.coherence === 'number'
              ? Math.max(0, Math.min(1, compass.coherence))
              : 0;
            compassValue = typeof compass.magnitude === 'number'
              ? Math.max(0, Math.min(1, compass.magnitude))
              : 0;
          } catch {
            // Malformed JSON — keep defaults
          }
        }
      }

      // ── Sediment marks ────────────────────────────────────────

      const rawMarks = db
        .select()
        .from(schema.sediment_marks)
        .limit(100)
        .all();

      const marks = rawMarks.map((m) => ({
        id: m.id as any,
        theme: m.theme,
        emotional_valence: m.emotional_valence,
        depth: m.depth,
        origin: m.origin as any,
        source_signal_id: m.source_signal_id as any,
        action_taken: m.action_taken as any,
        timestamp: m.created_at as any,
      }));

      // ── Sediment grooves ──────────────────────────────────────

      const rawGrooves = db
        .select()
        .from(schema.sediment_grooves)
        .limit(50)
        .all();

      const grooves = rawGrooves.map((g) => ({
        id: g.id as any,
        theme: g.theme,
        mark_count: g.mark_count,
        average_valence: g.average_valence,
        strength: g.strength,
        first_formed: g.first_formed as any,
        last_deepened: g.last_deepened as any,
      }));

      // ── Active generation ─────────────────────────────────────

      const currentGen = db
        .select()
        .from(schema.generations)
        .where(isNull(schema.generations.died_at))
        .orderBy(desc(schema.generations.born_at))
        .limit(1)
        .get();

      const generationNumber = currentGen?.number ?? 1;

      // ── Vitality score ────────────────────────────────────────

      let vitalityScore: number | null = null;

      if (currentGen) {
        const latestVitality = db
          .select({ vitality: schema.vitality_history.vitality })
          .from(schema.vitality_history)
          .where(eq(schema.vitality_history.generation_id, currentGen.id))
          .orderBy(desc(schema.vitality_history.cycle_count))
          .limit(1)
          .all();

        vitalityScore = latestVitality[0]?.vitality ?? null;
      }

      // ── Generation traits (habits, dispositions, biologicalAge) ──

      let habits: any[] = [];
      let dispositions: any[] = [];
      let biologicalAge = 0;

      if (currentGen) {
        const trait = db
          .select()
          .from(schema.generation_traits)
          .where(eq(schema.generation_traits.generation_id, currentGen.id))
          .orderBy(desc(schema.generation_traits.created_at))
          .limit(1)
          .get();

        if (trait) {
          try {
            habits = JSON.parse(trait.habits) ?? [];
          } catch { habits = []; }

          try {
            dispositions = JSON.parse(trait.dispositions) ?? [];
          } catch { dispositions = []; }

          try {
            const metrics = JSON.parse(trait.metrics) as { biological_age?: number };
            biologicalAge = typeof metrics.biological_age === 'number'
              ? Math.max(0, Math.min(1, metrics.biological_age))
              : 0;
          } catch { biologicalAge = 0; }
        }
      }

      // ── World activity ────────────────────────────────────────

      let worldActivity = 0;
      const worldState = worldOrchestrator.getCurrentState();
      if (worldState) {
        const lastCycleAt = worldState.metadata.last_cycle_at as number;
        const elapsed = now - lastCycleAt;
        worldActivity = Math.max(0, 1 - elapsed / (5 * 60 * 1_000));
      }

      // ── Assemble sediment layer ───────────────────────────────

      const sedimentLayers = {
        marks,
        grooves,
        dispositions,
        habits,
        depth: marks.length + grooves.length,
        last_updated: session?.last_activity_at ?? now,
      };

      // ── Build response ────────────────────────────────────────

      const response: NeuralStateResponse = {
        consciousnessScore,
        sedimentLayers: sedimentLayers as any,
        compassValue,
        generation: generationNumber,
        worldActivity,
        isProcessing,
        biologicalAge,
        vitality: vitalityScore,
      };

      return c.json(response);
    } catch (err) {
      console.error('[neural-routes] Failed to build neural state:', err);
      return c.json({ error: 'Failed to retrieve neural state' }, 500);
    }
  });

  return router;
}
