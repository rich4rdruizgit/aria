/**
 * ARIA — Session routes
 *
 * POST /api/session/connect  — Create or restore a session
 * POST /api/session/disconnect — Persist and close a session
 * GET  /api/state             — Get current session state
 */

import { Hono } from 'hono';
import type { SessionId, DispositionId, GrooveId, HabitId, Timestamp } from '@/types/common';
import type {
  SessionConnectRequest,
  SessionConnectResponse,
  SessionDisconnectRequest,
} from '@/types/api.types';
import type { Disposition, Habit } from '@/features/sediment/types/sediment.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';
import { requireSession } from '@/server/middleware/session';
import {
  createSession,
  restoreSession,
  getSessionState,
  disconnectSession,
} from '@/server/services/session-service';
import { getDB, schema } from '@/server/db';
import { isEmbeddingsEnabled } from '@/shared/utils/feature-flags';

const sessionRoutes = new Hono();

// ── POST /api/session/connect ────────────────────────────────────

sessionRoutes.post('/session/connect', async (c) => {
  const body = await c.req.json<SessionConnectRequest>();

  let result;

  if (body.session_id) {
    // Restore existing session
    result = await restoreSession(body.session_id);
  } else {
    // Create new session
    const sessionId = await createSession();
    result = await restoreSession(sessionId);
  }

  const defaultEnvironment: EnvironmentState = {
    presence: 'active',
    weather: 'calm',
    terrain: 'unknown',
    light: 'dim',
    last_event_timestamp: Date.now() as Timestamp,
    session_duration: 0,
    habitability_index: 0.5,
  };

  const response: SessionConnectResponse = {
    session: result.session,
    compass: result.compass,
    pillars: result.pillars,
    environment: defaultEnvironment,
    sediment_summary: result.sediment_summary,
  };

  if (isEmbeddingsEnabled()) {
    const db = getDB();

    const dbDispositions = db.select().from(schema.sediment_dispositions).all();
    response.dispositions = dbDispositions.map((d): Disposition => ({
      id: d.id as DispositionId,
      groove_id: d.groove_id as GrooveId,
      tendency: d.tendency as Disposition['tendency'],
      strength: d.strength,
      context_sensitivity: JSON.parse(d.context_sensitivity) as string[],
    }));

    const dbHabits = db.select().from(schema.sediment_habits).all();
    response.habits = dbHabits.map((h): Habit => ({
      id: h.id as HabitId,
      disposition_id: h.disposition_id as DispositionId,
      behavior: h.behavior,
      automaticity: h.automaticity,
      conscious_override_count: h.conscious_override_count,
      last_triggered: h.last_triggered as Timestamp,
    }));
  }

  return c.json(response);
});

// ── POST /api/session/disconnect ─────────────────────────────────

sessionRoutes.post('/session/disconnect', async (c) => {
  const body = await c.req.json<SessionDisconnectRequest>();

  await disconnectSession(body.session_id);

  return c.json({ status: 'disconnected', session_id: body.session_id });
});

// ── GET /api/state ───────────────────────────────────────────────

sessionRoutes.get('/state', requireSession, async (c) => {
  const sessionId = c.get('sessionId') as SessionId;
  const state = await getSessionState(sessionId);

  return c.json({ session: state });
});

export { sessionRoutes };
