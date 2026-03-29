/**
 * ARIA — Environment Store (ENV-01 → ENV-07)
 *
 * Manages ARIA's perception of the conversational space:
 * presence, weather, terrain, light, and session state.
 */

import { create } from 'zustand';
import type {
  EnvironmentState,
  PresenceLevel,
  Weather,
  Terrain,
  Light,
  SessionState,
  SessionEvent,
} from '@/features/environment/types/environment.types';
import { PRESENCE_DECAY } from '@/features/environment/types/environment.types';
import type { SessionId, Timestamp } from '@/types/common';
import { createTimestamp, createId } from '@/types/common';
import { clamp } from '@/shared/utils/clamp';
import { eventBus } from '@/shared/events/event-bus';

// ── Habitability weights ──────────────────────────────────────────

const PRESENCE_WEIGHT: Record<PresenceLevel, number> = {
  active: 1,
  passive: 0.7,
  fading: 0.3,
  absent: 0,
};

const WEATHER_WEIGHT: Record<Weather, number> = {
  warm: 1,
  calm: 0.8,
  cool: 0.4,
  shifting: 0.3,
  stormy: 0.1,
};

const TERRAIN_WEIGHT: Record<Terrain, number> = {
  open: 1,
  curious: 0.8,
  guarded: 0.4,
  unknown: 0.3,
  hostile: 0.1,
};

const LIGHT_WEIGHT: Record<Light, number> = {
  bright: 1,
  dim: 0.5,
  dark: 0.1,
};

// ── Presence decay order ──────────────────────────────────────────

const PRESENCE_ORDER: PresenceLevel[] = ['active', 'passive', 'fading', 'absent'];

const DECAY_THRESHOLDS: { from: PresenceLevel; to: PresenceLevel; ms: number }[] = [
  { from: 'active', to: 'passive', ms: PRESENCE_DECAY.active_to_passive },
  { from: 'passive', to: 'fading', ms: PRESENCE_DECAY.passive_to_fading },
  { from: 'fading', to: 'absent', ms: PRESENCE_DECAY.fading_to_absent },
];

// ── Default states ────────────────────────────────────────────────

export const DEFAULT_ENVIRONMENT: EnvironmentState = {
  presence: 'active',
  weather: 'calm',
  terrain: 'unknown',
  light: 'dim',
  last_event_timestamp: createTimestamp(),
  session_duration: 0,
  habitability_index: 0,
};

// ── Store interface ───────────────────────────────────────────────

export interface EnvironmentStoreState {
  environment: EnvironmentState;
  session: SessionState | null;

  // Presence (ENV-02)
  updatePresence: (activity: boolean) => void;
  tickPresence: (elapsedMs: number) => void;

  // Weather/Terrain/Light (ENV-03)
  updateWeather: (weather: Weather) => void;
  updateTerrain: (terrain: Terrain) => void;
  updateLight: (light: Light) => void;

  // Composite
  calculateHabitability: () => number; // ENV-07

  // Session
  startSession: (id: SessionId) => void;
  endSession: () => void;
  recordEvent: (event: SessionEvent) => void;

  // Internal
  _silenceAccumulator: number;
  reset: () => void;
}

function computeHabitability(env: EnvironmentState): number {
  const p = PRESENCE_WEIGHT[env.presence];
  const w = WEATHER_WEIGHT[env.weather];
  const t = TERRAIN_WEIGHT[env.terrain];
  const l = LIGHT_WEIGHT[env.light];
  return clamp(p * 0.3 + w * 0.25 + t * 0.25 + l * 0.2, 0, 1);
}

export const useEnvironmentStore = create<EnvironmentStoreState>((set, get) => ({
  environment: { ...DEFAULT_ENVIRONMENT, habitability_index: computeHabitability(DEFAULT_ENVIRONMENT) },
  session: null,
  _silenceAccumulator: 0,

  updatePresence: (activity: boolean) => {
    set((state) => {
      if (activity) {
        // Reset to active on user activity
        const prev = state.environment.presence;
        if (prev === 'active') return state;

        const newEnv: EnvironmentState = {
          ...state.environment,
          presence: 'active',
          last_event_timestamp: createTimestamp(),
        };
        newEnv.habitability_index = computeHabitability(newEnv);

        eventBus.emit(
          'environment:changed',
          { state: newEnv, changed_fields: ['presence'] },
          'environment-store',
        );

        return { environment: newEnv, _silenceAccumulator: 0 };
      }
      return state;
    });
  },

  tickPresence: (elapsedMs: number) => {
    set((state) => {
      const currentPresence = state.environment.presence;
      if (currentPresence === 'absent') return state;

      const newAccumulator = state._silenceAccumulator + elapsedMs;

      // Find current decay threshold
      const decayEntry = DECAY_THRESHOLDS.find((d) => d.from === currentPresence);
      if (!decayEntry) return state;

      if (newAccumulator >= decayEntry.ms) {
        const newEnv: EnvironmentState = {
          ...state.environment,
          presence: decayEntry.to,
          last_event_timestamp: createTimestamp(),
        };
        newEnv.habitability_index = computeHabitability(newEnv);

        eventBus.emit(
          'environment:changed',
          { state: newEnv, changed_fields: ['presence'] },
          'environment-store',
        );

        // Reset accumulator for the next decay level
        return { environment: newEnv, _silenceAccumulator: 0 };
      }

      return { _silenceAccumulator: newAccumulator };
    });
  },

  updateWeather: (weather: Weather) => {
    set((state) => {
      if (state.environment.weather === weather) return state;

      const newEnv: EnvironmentState = {
        ...state.environment,
        weather,
        last_event_timestamp: createTimestamp(),
      };
      newEnv.habitability_index = computeHabitability(newEnv);

      eventBus.emit(
        'environment:changed',
        { state: newEnv, changed_fields: ['weather'] },
        'environment-store',
      );

      return { environment: newEnv };
    });
  },

  updateTerrain: (terrain: Terrain) => {
    set((state) => {
      if (state.environment.terrain === terrain) return state;

      const newEnv: EnvironmentState = {
        ...state.environment,
        terrain,
        last_event_timestamp: createTimestamp(),
      };
      newEnv.habitability_index = computeHabitability(newEnv);

      eventBus.emit(
        'environment:changed',
        { state: newEnv, changed_fields: ['terrain'] },
        'environment-store',
      );

      return { environment: newEnv };
    });
  },

  updateLight: (light: Light) => {
    set((state) => {
      if (state.environment.light === light) return state;

      const newEnv: EnvironmentState = {
        ...state.environment,
        light,
        last_event_timestamp: createTimestamp(),
      };
      newEnv.habitability_index = computeHabitability(newEnv);

      eventBus.emit(
        'environment:changed',
        { state: newEnv, changed_fields: ['light'] },
        'environment-store',
      );

      return { environment: newEnv };
    });
  },

  calculateHabitability: () => {
    return computeHabitability(get().environment);
  },

  startSession: (id: SessionId) => {
    const now = createTimestamp();
    const session: SessionState = {
      id,
      started_at: now,
      last_activity_at: now,
      events: [],
      message_count: 0,
      decision_count: 0,
      signals_generated: 0,
      signals_acknowledged: 0,
      signals_ignored: 0,
    };
    set({ session });
  },

  endSession: () => {
    set({ session: null });
  },

  recordEvent: (event: SessionEvent) => {
    set((state) => {
      if (!state.session) return state;
      return {
        session: {
          ...state.session,
          events: [...state.session.events, event],
          last_activity_at: event.timestamp,
        },
      };
    });
  },

  reset: () => {
    const env = { ...DEFAULT_ENVIRONMENT, last_event_timestamp: createTimestamp() };
    env.habitability_index = computeHabitability(env);
    set({
      environment: env,
      session: null,
      _silenceAccumulator: 0,
    });
  },
}));
