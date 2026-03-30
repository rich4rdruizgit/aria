/**
 * ARIA — Session lifecycle service
 *
 * Manages session creation, restoration, state persistence, and disconnection.
 */

import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import { HTTPException } from 'hono/http-exception';
import { getDB, schema } from '@/server/db';
import type { SessionId, GenerationId, Timestamp } from '@/types/common';
import type { CompassState, PillarState, PillarValue } from '@/features/consciousness/types/compass.types';
import type { SessionState } from '@/features/environment/types/environment.types';
import type { SedimentLayer } from '@/features/sediment/types/sediment.types';
import type { InheritedSeedState, DeathEvent } from '@/features/lifecycle/types/lifecycle.types';
import { AbsenceService } from '@/features/subconscious/services/absence-service';
import type { AbsenceResult, ReconnectEffects } from '@/features/subconscious/services/absence-service';
import { LifecycleService } from '@/server/services/lifecycle-service';
import { ServerResonanceService } from '@/server/services/resonance-service';
import { isLifecycleEnabled } from '@/shared/utils/feature-flags';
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
 *
 * When lifecycle is enabled (ARIA_LIFECYCLE_ENABLED=true):
 * - Finds or creates the current alive generation
 * - If no generation exists, creates Gen 0
 * - Binds the session to the active generation via generation_id
 * - If seedState is provided (post-rebirth), uses inherited compass/pillars
 *
 * When lifecycle is disabled: behaves exactly as before — no generation binding.
 */
export async function createSession(options?: {
  generationId?: GenerationId;
  seedState?: InheritedSeedState;
}): Promise<SessionId> {
  const db = getDB();
  const id = randomUUID() as SessionId;
  const now = Date.now();

  let compassState = defaultCompassState();
  let pillarState = defaultPillarState();
  let generationId: GenerationId | null = null;

  // ── Lifecycle: generation binding ──────────────────────────────
  if (isLifecycleEnabled()) {
    const lifecycleService = new LifecycleService(db);

    if (options?.generationId) {
      // Explicit generation ID (e.g., after rebirth)
      generationId = options.generationId;
    } else {
      // Find alive generation or create Gen 0
      const aliveGen = lifecycleService.findAliveGeneration();
      if (aliveGen) {
        generationId = aliveGen.id;
      } else {
        // No alive generation — create Gen 0
        const genCount = lifecycleService.getGenerationCount();
        generationId = lifecycleService.createGeneration(
          null,           // no parent
          genCount,       // number (0 if first, otherwise continues lineage)
          '{}',           // no inherited traits for Gen 0
          '[]',           // no mutation log for Gen 0
        );
        console.log(`[ARIA:lifecycle] Gen ${genCount} created (id: ${generationId})`);
      }
    }

    // Apply inherited seed state if provided (post-rebirth)
    if (options?.seedState) {
      compassState = {
        ...compassState,
        ...options.seedState.compass,
        last_calibration: now as Timestamp,
        history: [],
      };
      pillarState = options.seedState.pillars;
    }
  }

  // ── Persist session row ────────────────────────────────────────
  // Use raw SQL for generation_id since it's an ALTER TABLE column
  // not in the original Drizzle schema definition for sessions
  if (generationId) {
    db.run(sql`
      INSERT INTO sessions (id, started_at, last_activity_at, compass_state, pillar_state, created_at, updated_at, generation_id)
      VALUES (${id}, ${now}, ${now}, ${JSON.stringify(compassState)}, ${JSON.stringify(pillarState)}, ${now}, ${now}, ${generationId as string})
    `);
  } else {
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
  }

  console.log(`[ARIA] Session created: ${id}${generationId ? ` (gen: ${generationId})` : ''}`);
  return id;
}

interface RestoredSession {
  session: SessionState;
  compass: CompassState;
  pillars: PillarState;
  sediment_summary: { depth: number; groove_count: number; habit_count: number };
  absence_effects?: ReconnectEffects;
  /** Present when death was detected on reconnect (lifecycle enabled).
   *  Client should show generational transition in the timeline UI. */
  death_event?: DeathEvent | null;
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
  let deathEvent: DeathEvent | null = null;
  const absenceDurationMs = now - (row.last_activity_at as number);

  if (sediment && absenceDurationMs > 0) {
    const absenceService = new AbsenceService();
    absenceEffects = absenceService.processReconnect(absenceDurationMs, sediment);

    // Apply inertia bump to compass (CMP-10)
    compass.inertia = normalizeToUnit(compass.inertia + absenceEffects.inertia_bump);

    // ── Lifecycle: check if inertia bump pushed past death threshold ──
    // GEN-10: Death conditions checked during absence-service processReconnect
    if (isLifecycleEnabled()) {
      // Get generation_id for this session via raw SQL (ALTER TABLE column)
      const genIdRow = db.all(sql`
        SELECT generation_id FROM sessions WHERE id = ${id}
      `)[0] as { generation_id: string | null } | undefined;

      const generationId = genIdRow?.generation_id as GenerationId | null;

      if (generationId) {
        const lifecycleService = new LifecycleService(db);
        const resonanceService = new ServerResonanceService();
        const saturation = await resonanceService.computeSaturation(id, db);
        const cycleCount = lifecycleService.getGenerationCycleCount(generationId);

        deathEvent = lifecycleService.checkDeathConditions(
          generationId,
          compass,
          sediment.habits,
          saturation,
          cycleCount,
        );

        if (deathEvent) {
          // Execute death → rebirth transition
          const { newGenerationId, seedState } = lifecycleService.handleDeath(
            deathEvent,
            compass,
            pillars,
            sediment,
          );

          console.log(`[ARIA:lifecycle] Death detected on reconnect: ${deathEvent.cause} (gen: ${generationId})`);

          // Create a new session bound to the new generation with inherited state.
          // The caller will need to use the new session for further interaction.
          // For now, we update the current session's generation_id to the new one
          // and apply inherited state so the user continues seamlessly.
          db.run(sql`
            UPDATE sessions SET generation_id = ${newGenerationId as string} WHERE id = ${id}
          `);

          // Apply inherited state to the compass and pillars being returned
          compass.angle = (seedState.compass.angle as number) ?? compass.angle;
          compass.inertia = seedState.compass.inertia ?? 0.1;
          compass.coherence = seedState.compass.coherence ?? 0.8;
          compass.magnitude = seedState.compass.magnitude ?? 0.3;
          compass.drift_rate = 0;
          compass.direction = (seedState.compass.direction as string) ?? 'unoriented';
          compass.symbol = (seedState.compass.symbol as string) ?? '';
          compass.pull = (seedState.compass.pull as string) ?? '';

          // Apply inherited pillars
          Object.assign(pillars, seedState.pillars);

          // Persist the updated state
          db.update(schema.sessions)
            .set({
              compass_state: JSON.stringify(compass),
              pillar_state: JSON.stringify(pillars),
              updated_at: now,
            })
            .where(eq(schema.sessions.id, id))
            .run();
        }
      }
    }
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
    death_event: deathEvent,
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
