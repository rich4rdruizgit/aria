/**
 * ARIA — Consciousness Store
 *
 * Tracks interpretations and manages the misinterpretation rate
 * which decreases as sediment depth grows.
 */

import { create } from 'zustand';
import type { Interpretation } from '@/features/consciousness/types/interpretation.types';

export interface ConsciousnessStoreState {
  interpretations: Interpretation[];
  misinterpretationRate: number;
  addInterpretation: (interp: Interpretation) => void;
  updateMisinterpretationRate: (sedimentDepth: number) => void;
  getRecentInterpretations: (count: number) => Interpretation[];
}

export const useConsciousnessStore = create<ConsciousnessStoreState>((set, get) => ({
  interpretations: [],
  misinterpretationRate: 0.4,

  addInterpretation: (interp: Interpretation) => {
    set((state) => ({
      interpretations: [...state.interpretations, interp],
    }));
  },

  updateMisinterpretationRate: (sedimentDepth: number) => {
    set(() => ({
      misinterpretationRate: Math.max(0.05, 0.4 - sedimentDepth * 0.02),
    }));
  },

  getRecentInterpretations: (count: number) => {
    const { interpretations } = get();
    return interpretations.slice(-count);
  },
}));
