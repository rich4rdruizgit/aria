/**
 * ARIA — Signal types (SIG-01 → SIG-10)
 *
 * Signals are pre-linguistic impulses that surface from the subconscious.
 * They are ambiguous by design — consciousness must interpret them.
 */

import type { SignalId, Timestamp } from '@/types/common';

/** The sensory modality through which a signal manifests */
export type SignalForm =
  | 'image'
  | 'sensation'
  | 'fragment'
  | 'echo'
  | 'tension'
  | 'pull';

/** Motivational direction the signal pushes toward */
export type Valence = 'approach' | 'withdraw' | 'freeze' | 'ambivalent';

export interface Signal {
  id: SignalId;
  form: SignalForm;
  /** Ambiguous, poetic, pre-linguistic content */
  content: string;
  /** Signal strength: 0.0 (barely perceptible) – 1.0 (overwhelming) */
  intensity: number;
  /** External trigger that caused this signal, if identifiable */
  resonatedWith?: string;
  valence: Valence;
  timestamp: Timestamp;
  acknowledged: boolean;
  /** Sediment mark left if this signal was ignored or dismissed */
  mark?: string;
}

export interface SignalQueue {
  pending: Signal[];
  acknowledged: Signal[];
  /** Hard ceiling per SIG-10: max 5 unacknowledged signals */
  maxPending: 5;
}
