/**
 * ARIA — Session routes
 *
 * POST /api/session/connect  — Create or restore a session
 * POST /api/session/disconnect — Persist and close a session
 * GET  /api/state             — Get current session state
 */

import { Hono } from 'hono';
import type { SessionId, Timestamp } from '@/types/common';
import type {
  SessionConnectRequest,
  SessionConnectResponse,
  SessionDisconnectRequest,
} from '@/types/api.types';
import type { EnvironmentState } from '@/features/environment/types/environment.types';
import { requireSession } from '@/server/middleware/session';
import {
  createSession,
  restoreSession,
  getSessionState,
  disconnectSession,
} from '@/server/services/session-service';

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
