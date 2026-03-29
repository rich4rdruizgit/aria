/**
 * ARIA — useSignals hook
 *
 * React hook wrapping the signal store for component consumption.
 */

import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import type { Signal } from '@/features/consciousness/types/signal.types';
import type { SignalId } from '@/types/common';

interface UseSignalsReturn {
  signals: Signal[];
  unacknowledged: Signal[];
  addSignal: (signal: Signal) => void;
  acknowledge: (id: SignalId) => void;
}

export function useSignals(): UseSignalsReturn {
  const pending = useSignalStore((s) => s.pending);
  const addSignal = useSignalStore((s) => s.addSignal);
  const acknowledgeSignal = useSignalStore((s) => s.acknowledgeSignal);
  const getUnacknowledged = useSignalStore((s) => s.getUnacknowledged);

  return {
    signals: pending,
    unacknowledged: getUnacknowledged(),
    addSignal,
    acknowledge: acknowledgeSignal,
  };
}
