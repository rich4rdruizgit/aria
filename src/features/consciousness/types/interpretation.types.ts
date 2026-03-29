/**
 * ARIA — Interpretation types (DLG-03, DLG-04)
 *
 * An interpretation is consciousness's attempt to make sense
 * of a raw signal — and the action it chose to take.
 */

import type { InterpretationId, SignalId, Timestamp } from '@/types/common';

/** What consciousness did with the interpreted signal */
export type ActionTaken = 'integrated' | 'dismissed' | 'conflicted' | 'ignored';

export interface Interpretation {
  id: InterpretationId;
  /** The signal this interpretation refers to */
  signalId: SignalId;
  /** Consciousness's narrative reading of the signal */
  conscious_reading: string;
  /** How confident consciousness is in its reading: 0.0 – 1.0 */
  confidence: number;
  action_taken: ActionTaken;
  timestamp: Timestamp;
}
