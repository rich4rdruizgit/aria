/**
 * ARIA — Conscious Service
 *
 * Orchestrates message processing through consciousness:
 * sends to backend, creates interpretations of pending signals.
 */

import { apiClient } from '@/shared/api';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import { useConsciousnessStore } from '@/features/consciousness/stores/consciousness-store';
import { useEnvironmentStore } from '@/features/environment/stores/environment-store';
import { interpretSignal } from '@/features/consciousness/services/signal-service';
import type { ActionTaken } from '@/features/consciousness/types/interpretation.types';
import { eventBus } from '@/shared/events/event-bus';
import type { EnvironmentState } from '@/features/environment/types/environment.types';
import type { JudgmentCycle } from '@/features/environment/types/judgment.types';

// ── Module-level judgment tracking ──────────────────────────────

let latestJudgmentCycle: JudgmentCycle | null = null;

eventBus.on('judgment:complete', (event) => {
  latestJudgmentCycle = event.payload.cycle;
});

interface ProcessMessageResponse {
  reply: string;
  signal_interpretations?: Array<{
    signal_id: string;
    reading: string;
    confidence: number;
    action: ActionTaken;
  }>;
}

interface EnvironmentContext {
  environment: EnvironmentState;
  latest_judgment?: JudgmentCycle;
}

interface ProcessMessageRequest {
  message: string;
  session_id: string;
  environment_context?: EnvironmentContext;
}

export async function processMessage(
  userMessage: string,
  sessionId: string,
): Promise<ProcessMessageResponse> {
  // Enrich the request with current environment state and latest judgment
  const environmentState = useEnvironmentStore.getState().environment;
  const environmentContext: EnvironmentContext = {
    environment: environmentState,
    ...(latestJudgmentCycle ? { latest_judgment: latestJudgmentCycle } : {}),
  };

  const response = await apiClient.post<ProcessMessageRequest, ProcessMessageResponse>(
    '/api/consciousness/process',
    {
      message: userMessage,
      session_id: sessionId,
      environment_context: environmentContext,
    },
  );

  // Interpret pending signals based on backend response
  if (response.signal_interpretations) {
    const signalStore = useSignalStore.getState();
    const consciousnessStore = useConsciousnessStore.getState();

    for (const si of response.signal_interpretations) {
      const pending = signalStore.pending.find((s) => (s.id as string) === si.signal_id);
      if (pending) {
        const interp = interpretSignal(pending.id, si.reading, si.confidence, si.action);
        consciousnessStore.addInterpretation(interp);
        signalStore.acknowledgeSignal(pending.id);
      }
    }
  }

  return response;
}
