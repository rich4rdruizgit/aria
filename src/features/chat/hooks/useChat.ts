import { useState, useCallback, useRef, useEffect } from 'react';
import { apiClient } from '@/shared/api/client';
import { eventBus } from '@/shared/events/event-bus';
import { createTimestamp } from '@/types/common';
import type { ChatMessageRequest, ChatMessageResponse, SessionConnectRequest, SessionConnectResponse } from '@/types/api.types';
import type { SessionId } from '@/types/common';
import { SessionPersistence } from '@/shared/persistence/session-persistence';
import type { Signal } from '@/features/consciousness/types/signal.types';
import { useCompassStore } from '@/features/consciousness/stores/compass-store';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import { useEnvironmentStore } from '@/features/environment/stores/environment-store';
import { useSedimentStore } from '@/features/sediment/stores/sediment-store';
import type { CycleEntry } from '@/features/state-timeline/types/timeline.types';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  signals?: Signal[];
}

interface UseChatReturn {
  messages: ChatMessage[];
  loading: boolean;
  connected: boolean;
  cycleEntries: CycleEntry[];
  sendMessage: (content: string) => Promise<void>;
  clearMessages: () => void;
  onTypingStart: () => void;
  onTypingStop: () => void;
}

let messageCounter = 0;

function createMessage(role: ChatMessage['role'], content: string, signals?: Signal[]): ChatMessage {
  messageCounter += 1;
  return {
    id: `msg-${Date.now()}-${messageCounter}`,
    role,
    content,
    timestamp: Date.now(),
    signals,
  };
}

export function useChat(): UseChatReturn {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [cycleEntries, setCycleEntries] = useState<CycleEntry[]>([]);
  const sessionIdRef = useRef<string>('');

  // Connect session on mount
  useEffect(() => {
    let cancelled = false;
    const persistence = new SessionPersistence();
    async function connectSession() {
      try {
        const storedSessionId = await persistence.getSessionId();
        const res = await apiClient.post<SessionConnectRequest, SessionConnectResponse>(
          '/api/session/connect',
          storedSessionId ? { session_id: storedSessionId } : {},
        );
        if (!cancelled) {
          sessionIdRef.current = res.session.id as string;
          await persistence.saveSessionId(res.session.id);
          setConnected(true);

          // Initialize stores with session state
          if (res.compass) {
            const compassStore = useCompassStore.getState();
            compassStore.applyDelta({
              angle_shift: res.compass.angle - compassStore.compass.angle,
              magnitude_delta: res.compass.magnitude - compassStore.compass.magnitude,
              wobble_delta: 0,
              new_direction: res.compass.direction,
              new_symbol: res.compass.symbol,
              new_pull: res.compass.pull,
              source: 'session_restore',
            });
          }

          if (res.pillars) {
            useCompassStore.getState().restorePillars(res.pillars);
          }

          // Hydrate sediment store with dispositions/habits from server (embeddings pipeline)
          if (res.dispositions && res.habits && (res.dispositions.length > 0 || res.habits.length > 0)) {
            useSedimentStore.getState().hydrateFromServer(res.dispositions, res.habits);
          }

          eventBus.emit('session:connect', { session_id: res.session.id, timestamp: createTimestamp() }, 'chat');
        }
      } catch {
        // Server not available — still allow typing, will retry on send
        if (!cancelled) setConnected(false);
      }
    }
    connectSession();
    return () => { cancelled = true; };
  }, []);

  const sendMessage = useCallback(async (content: string) => {
    if (!content.trim() || loading) return;

    const userMsg = createMessage('user', content.trim());
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    // Update environment: user is active
    useEnvironmentStore.getState().updatePresence(true);

    eventBus.emit(
      'user:message',
      { content: content.trim(), timestamp: createTimestamp() },
      'chat',
    );

    try {
      const response = await apiClient.post<ChatMessageRequest, ChatMessageResponse>(
        '/api/chat',
        {
          content: content.trim(),
          session_id: sessionIdRef.current as SessionId,
        },
      );

      // Apply compass delta to store
      if (response.compass_delta) {
        useCompassStore.getState().applyDelta(response.compass_delta);
      }

      // Apply pillar deltas to store
      if (response.pillar_deltas && response.pillar_deltas.length > 0) {
        const compassStore = useCompassStore.getState();
        for (const pd of response.pillar_deltas) {
          compassStore.updatePillar(pd.pillar, pd.delta);
        }
      }

      // Add signals to signal store
      if (response.signals && response.signals.length > 0) {
        const signalStore = useSignalStore.getState();
        for (const signal of response.signals) {
          signalStore.addSignal(signal);
        }

        // Individual signal events are emitted by addSignal in the store
      }

      // Update environment from snapshot
      if (response.environment_snapshot) {
        const envStore = useEnvironmentStore.getState();
        envStore.updateWeather(response.environment_snapshot.weather);
        envStore.updateTerrain(response.environment_snapshot.terrain);
        envStore.updateLight(response.environment_snapshot.light);
      }

      // Emit judgment event
      if (response.judgment) {
        eventBus.emit(
          'judgment:complete',
          { cycle: response.judgment },
          'chat',
        );
      }

      // Emit lifecycle events if death detected in this cycle
      if (response.death_event) {
        eventBus.emit(
          'lifecycle:death_detected',
          {
            generation_id: response.death_event.generation_id as string,
            cause: response.death_event.cause,
            biological_age: response.death_event.biological_age,
          },
          'chat',
        );
      }

      // Build and prepend CycleEntry
      setCycleEntries((prev) => {
        const entry: CycleEntry = {
          id: `cycle-${Date.now()}-${prev.length + 1}`,
          cycle_number: prev.length + 1,
          timestamp: Date.now(),
          compass: response.compass_delta
            ? {
                angle_shift: response.compass_delta.angle_shift,
                magnitude_delta: response.compass_delta.magnitude_delta,
                new_direction: response.compass_delta.new_direction,
                new_pull: response.compass_delta.new_pull,
              }
            : undefined,
          pillar_deltas: (response.pillar_deltas ?? []).map((pd) => ({
            pillar: pd.pillar,
            delta: pd.delta,
            reason: pd.reason,
          })),
          environment: response.environment_snapshot
            ? {
                weather: response.environment_snapshot.weather,
                terrain: response.environment_snapshot.terrain,
                light: response.environment_snapshot.light,
              }
            : undefined,
          signal_count: response.signals?.length ?? 0,
        };
        return [entry, ...prev];
      });

      const ariaMsg = createMessage('assistant', response.reply, response.signals);
      setMessages((prev) => [...prev, ariaMsg]);
    } catch (error) {
      const errorMsg = createMessage(
        'assistant',
        'Error en el procesamiento consciente.',
      );
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  }, [loading]);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  const typingStartRef = useRef<number | null>(null);

  const onTypingStart = useCallback(() => {
    if (typingStartRef.current === null) {
      typingStartRef.current = Date.now();
      eventBus.emit(
        'user:typing_start',
        { timestamp: createTimestamp() },
        'chat',
      );
    }
  }, []);

  const onTypingStop = useCallback(() => {
    const startedAt = typingStartRef.current;
    typingStartRef.current = null;
    const durationMs = startedAt !== null ? Date.now() - startedAt : 0;
    eventBus.emit(
      'user:typing_stop',
      { timestamp: createTimestamp(), duration_ms: durationMs },
      'chat',
    );
  }, []);

  return { messages, loading, connected, cycleEntries, sendMessage, clearMessages, onTypingStart, onTypingStop };
}
