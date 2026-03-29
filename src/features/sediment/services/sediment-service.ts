/**
 * ARIA — Sediment Service (SED-01 → SED-09)
 *
 * Orchestrates the sediment lifecycle: listens for events,
 * deposits marks, and runs the promotion chain.
 */

import { eventBus } from '@/shared/events/event-bus';
import { useSedimentStore } from '@/features/sediment/stores/sediment-store';
import { createTimestamp } from '@/types/common';
import type { MarkOrigin } from '@/features/sediment/types/sediment.types';

export class SedimentService {
  private unsubscribers: (() => void)[] = [];
  private cycleCount = 0;

  start(): void {
    // Listen for acknowledged signals → deposit mark from interpretation
    this.unsubscribers.push(
      eventBus.on('signal:acknowledged', (event) => {
        const { signal_id, action } = event.payload;
        const originMap: Record<string, MarkOrigin> = {
          integrated: 'signal_integrated',
          dismissed: 'signal_dismissed',
          conflicted: 'signal_conflicted',
          ignored: 'signal_ignored',
        };

        useSedimentStore.getState().depositMark({
          source_signal_id: signal_id,
          action_taken: action,
          theme: `signal-${action}`,
          emotional_valence: action === 'integrated' ? 0.3 : action === 'dismissed' ? -0.3 : 0,
          timestamp: createTimestamp(),
          origin: originMap[action] ?? 'signal_integrated',
        });
      }),
    );

    // Listen for ignored signals → deposit mark with 'signal_ignored' origin
    this.unsubscribers.push(
      eventBus.on('signal:ignored', (event) => {
        const { signal_id, valence } = event.payload;
        const valenceMap: Record<string, number> = {
          approach: 0.2,
          withdraw: -0.4,
          freeze: -0.2,
          ambivalent: 0,
        };

        useSedimentStore.getState().depositMark({
          source_signal_id: signal_id,
          theme: 'signal-ignored',
          emotional_valence: valenceMap[valence] ?? 0,
          timestamp: createTimestamp(),
          origin: 'signal_ignored',
        });
      }),
    );

    // Listen for decisions → deposit mark from outcome
    this.unsubscribers.push(
      eventBus.on('decision:made', (event) => {
        const { outcome } = event.payload;
        useSedimentStore.getState().depositMark({
          theme: `decision-${outcome.chosenOptionId}`,
          emotional_valence: outcome.regret_potential > 0.5 ? -0.3 : 0.2,
          timestamp: createTimestamp(),
          origin: 'decision_made',
        });
      }),
    );
  }

  /** Run one promotion cycle — called per judgment cycle */
  runCycle(): void {
    this.cycleCount++;
    const store = useSedimentStore.getState();

    // Deepen all marks
    store.deepenMarks();

    // Process grooves from marks
    store.processGrooves();

    // Check grooves for disposition promotion
    const { grooves, dispositions } = useSedimentStore.getState().sediment;
    for (const groove of grooves) {
      if (groove.strength >= 0.6 && this.cycleCount >= 10) {
        const hasDisposition = dispositions.some(
          (d) => d.groove_id === groove.id,
        );
        if (!hasDisposition) {
          useSedimentStore.getState().formDisposition(groove.id);
        }
      }
    }

    // Check dispositions for habit crystallization
    const currentDispositions =
      useSedimentStore.getState().sediment.dispositions;
    const currentHabits = useSedimentStore.getState().sediment.habits;
    for (const disposition of currentDispositions) {
      if (disposition.strength >= 0.8 && this.cycleCount >= 20) {
        const hasHabit = currentHabits.some(
          (h) => h.disposition_id === disposition.id,
        );
        if (!hasHabit) {
          useSedimentStore.getState().crystallizeHabit(disposition.id);
        }
      }
    }
  }

  getCycleCount(): number {
    return this.cycleCount;
  }

  stop(): void {
    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers = [];
    this.cycleCount = 0;
  }
}
