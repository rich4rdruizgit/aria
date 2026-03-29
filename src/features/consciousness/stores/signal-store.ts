/**
 * ARIA — Signal Store (SIG-01 → SIG-10)
 *
 * Manages the signal queue: max 5 pending (FIFO),
 * transitions signals through acknowledgment.
 */

import { create } from 'zustand';
import type { Signal } from '@/features/consciousness/types/signal.types';
import type { SignalId } from '@/types/common';
import { eventBus } from '@/shared/events/event-bus';

const MAX_PENDING = 5;

export interface SignalStoreState {
  pending: Signal[];
  acknowledged: Signal[];
  addSignal: (signal: Signal) => void;
  acknowledgeSignal: (id: SignalId) => void;
  getUnacknowledged: () => Signal[];
  getPending: () => Signal[];
  clear: () => void;
}

export const useSignalStore = create<SignalStoreState>((set, get) => ({
  pending: [],
  acknowledged: [],

  addSignal: (signal: Signal) => {
    set((state) => {
      const newPending = [...state.pending];
      const newAcknowledged = [...state.acknowledged];

      // If at capacity, move oldest pending to acknowledged with mark
      if (newPending.length >= MAX_PENDING) {
        const oldest = newPending.shift()!;
        newAcknowledged.push({
          ...oldest,
          acknowledged: true,
          mark: 'auto-displaced',
        });
      }

      newPending.push(signal);

      return { pending: newPending, acknowledged: newAcknowledged };
    });

    eventBus.emit('signal:generated', { signal }, 'signal-store');
  },

  acknowledgeSignal: (id: SignalId) => {
    set((state) => {
      const idx = state.pending.findIndex((s) => s.id === id);
      if (idx === -1) return state;

      const signal = state.pending[idx];
      const acknowledged: Signal = { ...signal, acknowledged: true };

      return {
        pending: state.pending.filter((_, i) => i !== idx),
        acknowledged: [...state.acknowledged, acknowledged],
      };
    });

    eventBus.emit(
      'signal:acknowledged',
      { signal_id: id, action: 'integrated' },
      'signal-store',
    );
  },

  getUnacknowledged: () => {
    return get().pending.filter((s) => !s.acknowledged);
  },

  getPending: () => {
    return get().pending;
  },

  clear: () => {
    set({ pending: [], acknowledged: [] });
  },
}));
