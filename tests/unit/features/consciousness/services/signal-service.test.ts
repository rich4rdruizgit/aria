import { describe, it, expect, beforeEach } from 'vitest';
import { createSignal, queueSignal, interpretSignal } from '@/features/consciousness/services/signal-service';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import { createId } from '@/types/common';
import { eventBus } from '@/shared/events/event-bus';
import type { SignalId } from '@/types/common';

describe('SignalService', () => {
  beforeEach(() => {
    useSignalStore.getState().clear();
    eventBus.clear();
  });

  describe('createSignal', () => {
    it('creates a signal with correct fields', () => {
      const signal = createSignal('sensation', 'warm pulse', 0.7, 'approach', 'user greeting');

      expect(signal.form).toBe('sensation');
      expect(signal.content).toBe('warm pulse');
      expect(signal.intensity).toBe(0.7);
      expect(signal.valence).toBe('approach');
      expect(signal.resonatedWith).toBe('user greeting');
      expect(signal.acknowledged).toBe(false);
      expect(signal.id).toBeTruthy();
      expect(signal.timestamp).toBeGreaterThan(0);
    });

    it('clamps intensity to [0, 1]', () => {
      const over = createSignal('tension', 'too much', 1.5, 'withdraw');
      expect(over.intensity).toBe(1);

      const under = createSignal('tension', 'too little', -0.3, 'freeze');
      expect(under.intensity).toBe(0);
    });
  });

  describe('queueSignal', () => {
    it('dispatches signal to the store', () => {
      const signal = createSignal('echo', 'distant hum', 0.4, 'ambivalent');
      queueSignal(signal);

      expect(useSignalStore.getState().pending).toHaveLength(1);
      expect(useSignalStore.getState().pending[0].id).toBe(signal.id);
    });
  });

  describe('interpretSignal', () => {
    it('creates an interpretation with correct fields', () => {
      const signalId = createId<'SignalId'>('sig-test');
      const interp = interpretSignal(signalId, 'curiosity about the unknown', 0.8, 'integrated');

      expect(interp.signalId).toBe(signalId);
      expect(interp.conscious_reading).toBe('curiosity about the unknown');
      expect(interp.confidence).toBe(0.8);
      expect(interp.action_taken).toBe('integrated');
      expect(interp.id).toBeTruthy();
      expect(interp.timestamp).toBeGreaterThan(0);
    });

    it('clamps confidence to [0, 1]', () => {
      const signalId = createId<'SignalId'>('sig-test');
      const interp = interpretSignal(signalId, 'overconfident', 1.5, 'dismissed');
      expect(interp.confidence).toBe(1);
    });
  });
});
