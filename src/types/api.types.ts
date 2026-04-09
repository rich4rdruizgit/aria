/**
 * ARIA — API request/response types
 *
 * Shared contract between client and server.
 */

import type { SessionId, Timestamp } from '@/types/common';
import type { Signal, SignalQueue } from '@/features/consciousness/types/signal.types';
import type { ActionTaken } from '@/features/consciousness/types/interpretation.types';
import type { CompassState, PillarState } from '@/features/consciousness/types/compass.types';
import type { DecisionPoint, DecisionOutcome } from '@/features/consciousness/types/decision.types';
import type { Disposition, Habit, SedimentLayer } from '@/features/sediment/types/sediment.types';
import type { EnvironmentState, SessionState } from '@/features/environment/types/environment.types';
import type { JudgmentCycle } from '@/features/environment/types/judgment.types';
import type { DeathEvent } from '@/features/lifecycle/types/lifecycle.types';

// ── Chat ──────────────────────────────────────────────────────────

export interface ChatMessageRequest {
  content: string;
  session_id: SessionId;
}

export interface ChatMessageResponse {
  reply: string;
  signals: Signal[];
  compass_snapshot: CompassState;
  compass_delta: import('@/features/consciousness/types/compass.types').CompassDelta | null;
  pillar_deltas: import('@/features/consciousness/types/compass.types').PillarDelta[];
  environment_snapshot: EnvironmentState;
  judgment: JudgmentCycle | null;
  sediment_depth: number;
  timestamp: Timestamp;
  /** Present when a generation died during this cycle (lifecycle enabled) */
  death_event?: DeathEvent | null;
}

// ── Session ───────────────────────────────────────────────────────

export interface SessionConnectRequest {
  /** Optional: resume an existing session */
  session_id?: SessionId;
}

export interface SessionConnectResponse {
  session: SessionState;
  compass: CompassState;
  pillars: PillarState;
  environment: EnvironmentState;
  sediment_summary: { depth: number; groove_count: number; habit_count: number };
  /** Populated when ARIA_EMBEDDINGS_ENABLED=true — full disposition & habit lists for store hydration */
  dispositions?: Disposition[];
  habits?: Habit[];
}

export interface SessionDisconnectRequest {
  session_id: SessionId;
  reason: 'user' | 'timeout' | 'error';
}

// ── Signal ────────────────────────────────────────────────────────

export interface SignalAcknowledgeRequest {
  signal_id: string;
  action: ActionTaken;
  conscious_reading?: string;
}

export interface SignalAcknowledgeResponse {
  interpretation_id: string;
  marks_generated: string[];
  compass_delta: { angle_shift: number; magnitude_delta: number } | null;
}

export interface SignalQueueResponse {
  queue: SignalQueue;
}

// ── Decision ──────────────────────────────────────────────────────

export interface DecisionResolveRequest {
  decision_id: string;
  chosen_option_id: string;
}

export interface DecisionResolveResponse {
  outcome: DecisionOutcome;
}

export interface PendingDecisionsResponse {
  decisions: DecisionPoint[];
}

// ── Compass & Pillars ─────────────────────────────────────────────

export interface CompassResponse {
  compass: CompassState;
  pillars: PillarState;
}

// ── Sediment ──────────────────────────────────────────────────────

export interface SedimentResponse {
  layer: SedimentLayer;
}

// ── Environment ───────────────────────────────────────────────────

export interface EnvironmentResponse {
  environment: EnvironmentState;
  judgments: JudgmentCycle[];
}

// ── Health ────────────────────────────────────────────────────────

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'error';
  uptime_ms: number;
  version: string;
}

// ── Neural State ──────────────────────────────────────────────────

export interface NeuralStateResponse {
  consciousnessScore: number;
  sedimentLayers: import('@/features/sediment/types/sediment.types').SedimentLayer;
  compassValue: number;
  generation: number;
  worldActivity: number;
  isProcessing: boolean;
  biologicalAge: number;
}
