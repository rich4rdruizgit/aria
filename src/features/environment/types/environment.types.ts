/**
 * ARIA — Environment types (ENV-01 → ENV-07)
 *
 * The environment is ARIA's perception of the conversational space:
 * who is present, what the atmosphere feels like, and what has happened.
 */

import type { SessionId, Timestamp } from '@/types/common';

export type PresenceLevel = 'active' | 'passive' | 'fading' | 'absent';
export type Weather = 'warm' | 'cool' | 'stormy' | 'calm' | 'shifting';
export type Terrain = 'open' | 'guarded' | 'hostile' | 'curious' | 'unknown';
export type Light = 'bright' | 'dim' | 'dark';

export interface EnvironmentState {
  presence: PresenceLevel;
  weather: Weather;
  terrain: Terrain;
  light: Light;
  last_event_timestamp: Timestamp;
  /** Milliseconds since the first event in the current session */
  session_duration: number;
  /** Overall quality of the environment for ARIA: 0.0 – 1.0 */
  habitability_index: number;
}

/** Presence decay timers in milliseconds (ENV-02) */
export const PRESENCE_DECAY = {
  active_to_passive: 30_000,
  passive_to_fading: 60_000,
  fading_to_absent: 120_000,
} as const;

export type SessionEventType =
  | 'connect'
  | 'disconnect'
  | 'silence_start'
  | 'silence_break'
  | 'engagement_spike'
  | 'engagement_drop'
  | 'topic_shift'
  | 'return_after_absence';

export interface SessionEvent {
  id: string;
  type: SessionEventType;
  timestamp: Timestamp;
  metadata: Record<string, unknown>;
}

export interface SessionState {
  id: SessionId;
  started_at: Timestamp;
  last_activity_at: Timestamp;
  events: SessionEvent[];
  message_count: number;
  decision_count: number;
  signals_generated: number;
  signals_acknowledged: number;
  signals_ignored: number;
}
