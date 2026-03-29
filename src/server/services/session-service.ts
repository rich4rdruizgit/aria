/**
 * ARIA — Session lifecycle service
 *
 * Manages session creation, restoration, state persistence, and disconnection.
 */

import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { HTTPException } from 'hono/http-exception';
import { getDB, schema } from '@/server/db';
import type { SessionId, Timestamp } from '@/types/common';
import type { CompassState, PillarState, PillarValue } from '@/features/consciousness/types/compass.types';
import type { SessionState } from '@/features/environment/types/environment.types';
import type { SedimentLayer } from '@/features/sediment/types/sediment.types';
import { AbsenceService } from '@/features/subconscious/services/absence-service';
import type { AbsenceResult, ReconnectEffects } from '@/features/subconscious/services/absence-service';
import { normalizeToUnit } from '@/shared/utils/clamp';

// ── Default states for new sessions ──────────────────────────────

function defaultPillarValue(): PillarValue {
  return {
    current: 0.05,
    baseline: 0.05,
    momentum: 0,
    last_judgment_impact: 0,
  };
}

function defaultPillarState(): PillarState {
  return {
    self: defaultPillarValue(),
    temporal: defaultPillarValue(),
    consequences: defaultPillarValue(),
    agency: defaultPillarValue(),
  };
}

function defaultCompassState(): CompassState {
  const now = Date.now() as Timestamp;
  return {
    direction: 'curiosity',
    magnitude: 0.3,
    symbol: '\u2192',
    pull: 'toward understanding',
    angle: 0,
    inertia: 0.1,
    coherence: 0.8,
    drift_rate: 0,
    last_calibration: now,
    history: [],
  };
}

// ── Service methods ──────────────────────────────────────────────

/**
 * Create a new session and persist it in the database.
 */
export async function createSession(): Promise<SessionId> {
  const db = getDB();
  const id = randomUUID() as SessionId;
  const now = Date.now();

  const compassState = defaultCompassState();
  const pillarState = defaultPillarState();

  db.insert(schema.sessions)
    .values({
      id,
      started_at: now,
      last_activity_at: now,
      compass_state: JSON.stringify(compassState),
      pillar_state: JSON.stringify(pillarState),
      created_at: now,
      updated_at: now,
    })
    .run();

  console.log(`[ARIA] Session created: ${id}`);
  return id;
}

interface RestoredSession {
  session: SessionState;
  compass: CompassState;
  pillars: PillarState;
  sediment_summary: { depth: number; groove_count: number; habit_count: number };
  absence_effects?: ReconnectEffects;
}

/**
 * Restore an existing session from the database.
 * Returns full session state including compass, pillars, sediment summary,
 * and absence effects if this is a reconnection.
 */
export async function restoreSession(
  id: SessionId,
  sediment?: SedimentLayer,
): Promise<RestoredSession> {
  const db = getDB();

  const row = db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();

  if (!row) {
    throw new HTTPException(404, { message: `Session not found: ${id}` });
  }

  // Update last activity
  const now = Date.now();
  db.update(schema.sessions)
    .set({ last_activity_at: now, updated_at: now })
    .where(eq(schema.sessions.id, id))
    .run();

  // Parse stored JSON states
  const compass: CompassState = row.compass_state
    ? JSON.parse(row.compass_state)
    : defaultCompassState();

  const pillars: PillarState = row.pillar_state
    ? JSON.parse(row.pillar_state)
    : defaultPillarState();

  // Count messages for session state
  const messageRows = db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.session_id, id))
    .all();

  // Count signals
  const signalRows = db
    .select()
    .from(schema.signals)
    .where(eq(schema.signals.session_id, id))
    .all();

  const acknowledgedCount = signalRows.filter((s) => s.acknowledged).length;
  const ignoredCount = signalRows.filter((s) => !s.acknowledged).length;

  // Count decisions
  const decisionRows = db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.session_id, id))
    .all();

  // Sediment summary
  const markRows = db
    .select()
    .from(schema.sediment_marks)
    .where(eq(schema.sediment_marks.session_id, id))
    .all();

  const grooveRows = db.select().from(schema.sediment_grooves).all();

  const session: SessionState = {
    id,
    started_at: row.started_at as Timestamp,
    last_activity_at: now as Timestamp,
    events: [],
    message_count: messageRows.length,
    decision_count: decisionRows.length,
    signals_generated: signalRows.length,
    signals_acknowledged: acknowledgedCount,
    signals_ignored: ignoredCount,
  };

  const totalDepth = markRows.reduce((sum, m) => sum + m.depth, 0);

  // Calculate absence duration and apply reconnect effects
  let absenceEffects: ReconnectEffects | undefined;
  const absenceDurationMs = now - (row.last_activity_at as number);

  if (sediment && absenceDurationMs > 0) {
    const absenceService = new AbsenceService();
    absenceEffects = absenceService.processReconnect(absenceDurationMs, sediment);

    // Apply inertia bump to compass (CMP-10)
    compass.inertia = normalizeToUnit(compass.inertia + absenceEffects.inertia_bump);
  }

  return {
    session,
    compass,
    pillars,
    sediment_summary: {
      depth: totalDepth,
      groove_count: grooveRows.length,
      habit_count: 0, // Habits are computed, not stored yet
    },
    absence_effects: absenceEffects,
  };
}

/**
 * Persist final state, run absence processing, and close the session.
 */
export async function disconnectSession(
  id: SessionId,
  sediment?: SedimentLayer,
): Promise<AbsenceResult | null> {
  const db = getDB();
  const now = Date.now();

  const row = db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();

  if (!row) {
    throw new HTTPException(404, { message: `Session not found: ${id}` });
  }

  db.update(schema.sessions)
    .set({ last_activity_at: now, updated_at: now })
    .where(eq(schema.sessions.id, id))
    .run();

  // Trigger absence processing if sediment is provided
  let absenceResult: AbsenceResult | null = null;
  if (sediment) {
    const absenceService = new AbsenceService();
    absenceResult = absenceService.processDisconnect(sediment);
  }

  console.log(`[ARIA] Session disconnected: ${id}`);
  return absenceResult;
}

/**
 * Get the current state of a session without modifying it.
 */
export async function getSessionState(id: SessionId): Promise<SessionState> {
  const db = getDB();

  const row = db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();

  if (!row) {
    throw new HTTPException(404, { message: `Session not found: ${id}` });
  }

  const messageCount = db
    .select()
    .from(schema.messages)
    .where(eq(schema.messages.session_id, id))
    .all().length;

  const signalRows = db
    .select()
    .from(schema.signals)
    .where(eq(schema.signals.session_id, id))
    .all();

  const decisionCount = db
    .select()
    .from(schema.decisions)
    .where(eq(schema.decisions.session_id, id))
    .all().length;

  return {
    id,
    started_at: row.started_at as Timestamp,
    last_activity_at: row.last_activity_at as Timestamp,
    events: [],
    message_count: messageCount,
    decision_count: decisionCount,
    signals_generated: signalRows.length,
    signals_acknowledged: signalRows.filter((s) => s.acknowledged).length,
    signals_ignored: signalRows.filter((s) => !s.acknowledged).length,
  };
}
