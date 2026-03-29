/**
 * ARIA — Signal routes
 *
 * POST /api/signal/interpret   — Interpret a signal (conscious acknowledgment)
 * GET  /api/signals/:sessionId — Get all signals for a session
 */

import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import type { SignalId, Timestamp } from '@/types/common';
import type { Signal } from '@/features/consciousness/types/signal.types';
import type { SignalForm, Valence } from '@/features/consciousness/types/signal.types';
import { getDB, schema } from '@/server/db';

const signalRoutes = new Hono();

interface InterpretRequest {
  signalId: string;
  reading: string;
  confidence: number;
  action_taken: string;
}

// ── POST /api/signal/interpret ───────────────────────────────────

signalRoutes.post('/signal/interpret', async (c) => {
  const body = await c.req.json<InterpretRequest>();
  const { signalId, reading, confidence, action_taken } = body;

  if (!signalId || !reading || confidence == null || !action_taken) {
    return c.json({ error: 'Missing required fields', code: 400 }, 400);
  }

  const db = getDB();
  const now = Date.now();

  // Verify signal exists
  const signal = db
    .select()
    .from(schema.signals)
    .where(eq(schema.signals.id, signalId))
    .get();

  if (!signal) {
    return c.json({ error: 'Signal not found', code: 404 }, 404);
  }

  // Create interpretation
  const interpretationId = randomUUID();
  db.insert(schema.interpretations)
    .values({
      id: interpretationId,
      signal_id: signalId,
      session_id: signal.session_id,
      conscious_reading: reading,
      confidence,
      action_taken,
      created_at: now,
    })
    .run();

  // Mark signal as acknowledged
  db.update(schema.signals)
    .set({ acknowledged: true })
    .where(eq(schema.signals.id, signalId))
    .run();

  return c.json({
    interpretation_id: interpretationId,
    marks_generated: [], // Sediment mark generation is Phase 2
    compass_delta: null, // Compass recalculation is Phase 2
  });
});

// ── GET /api/signals/:sessionId ──────────────────────────────────

signalRoutes.get('/signals/:sessionId', async (c) => {
  const sessionId = c.req.param('sessionId');
  const db = getDB();

  const rows = db
    .select()
    .from(schema.signals)
    .where(eq(schema.signals.session_id, sessionId))
    .all();

  const signals: Signal[] = rows.map((row) => ({
    id: row.id as SignalId,
    form: row.form as SignalForm,
    content: row.content,
    intensity: row.intensity,
    valence: row.valence as Valence,
    timestamp: row.created_at as Timestamp,
    acknowledged: row.acknowledged,
    mark: row.mark ?? undefined,
  }));

  return c.json({ signals });
});

export { signalRoutes };
