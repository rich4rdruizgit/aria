/**
 * ARIA — Adaptive Recursive Intelligence Architecture
 * Root type definitions
 */

export type AriaPhase = 'foundation' | 'consciousness' | 'subconscious' | 'sediment' | 'environment';

// ── Common / Branded types ────────────────────────────────────────
export type {
  Brand,
  SignalId,
  InterpretationId,
  DecisionId,
  SessionId,
  GrooveId,
  MarkId,
  DispositionId,
  HabitId,
  Timestamp,
} from './common';

export { createId, createTimestamp } from './common';

// ── API types ─────────────────────────────────────────────────────
export type {
  ChatMessageRequest,
  ChatMessageResponse,
  SessionConnectRequest,
  SessionConnectResponse,
  SessionDisconnectRequest,
  SignalAcknowledgeRequest,
  SignalAcknowledgeResponse,
  SignalQueueResponse,
  DecisionResolveRequest,
  DecisionResolveResponse,
  PendingDecisionsResponse,
  CompassResponse,
  SedimentResponse,
  EnvironmentResponse,
  HealthResponse,
} from './api.types';
