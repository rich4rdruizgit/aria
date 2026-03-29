/**
 * ARIA — UI Store
 *
 * Lightweight store for UI state: current view, processing flag,
 * subconscious activity indicator.
 */

import { create } from 'zustand';

export interface UIStoreState {
  currentView: 'chat' | 'architecture';
  processing: boolean;
  subActive: boolean;
  setView: (view: 'chat' | 'architecture') => void;
  setProcessing: (v: boolean) => void;
  setSubActive: (v: boolean) => void;
}

export const useUIStore = create<UIStoreState>((set) => ({
  currentView: 'chat',
  processing: false,
  subActive: false,

  setView: (view: 'chat' | 'architecture') => {
    set({ currentView: view });
  },

  setProcessing: (v: boolean) => {
    set({ processing: v });
  },

  setSubActive: (v: boolean) => {
    set({ subActive: v });
  },
}));
