/**
 * ARIA — Signal Service
 *
 * Factory and dispatch layer for signals and interpretations.
 */

import { createId, createTimestamp } from '@/types/common';
import type { SignalId, InterpretationId } from '@/types/common';
import type { Signal, SignalForm, Valence } from '@/features/consciousness/types/signal.types';
import type { ActionTaken, Interpretation } from '@/features/consciousness/types/interpretation.types';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import { normalizeToUnit } from '@/shared/utils/clamp';

export function createSignal(
  form: SignalForm,
  content: string,
  intensity: number,
  valence: Valence,
  resonatedWith?: string,
): Signal {
  return {
    id: createId<'SignalId'>(`sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    form,
    content,
    intensity: normalizeToUnit(intensity),
    valence,
    resonatedWith,
    timestamp: createTimestamp(),
    acknowledged: false,
  };
}

export function queueSignal(signal: Signal): void {
  useSignalStore.getState().addSignal(signal);
}

export function interpretSignal(
  signalId: SignalId,
  reading: string,
  confidence: number,
  action_taken: ActionTaken,
): Interpretation {
  return {
    id: createId<'InterpretationId'>(`int-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    signalId,
    conscious_reading: reading,
    confidence: normalizeToUnit(confidence),
    action_taken,
    timestamp: createTimestamp(),
  };
}
