import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import { eventBus } from '@/shared/events/event-bus';
import { createId, createTimestamp } from '@/types/common';
import type { Signal } from '@/features/consciousness/types/signal.types';
import type { SignalId } from '@/types/common';

function makeSignal(overrides: Partial<Signal> = {}): Signal {
  return {
    id: createId<'SignalId'>(`sig-${Math.random().toString(36).slice(2, 8)}`),
    form: 'sensation',
    content: 'a faint hum',
    intensity: 0.5,
    valence: 'approach',
    timestamp: createTimestamp(),
    acknowledged: false,
    ...overrides,
  };
}

describe('SignalStore', () => {
  beforeEach(() => {
    useSignalStore.getState().clear();
    eventBus.clear();
  });

  it('addSignal adds to pending (max 5 FIFO per SIG-10)', () => {
    const store = useSignalStore.getState();
    const signal = makeSignal();

    store.addSignal(signal);

    expect(useSignalStore.getState().pending).toHaveLength(1);
    expect(useSignalStore.getState().pending[0]).toEqual(signal);
  });

  it('acknowledge transitions signal from pending to acknowledged', () => {
    const store = useSignalStore.getState();
    const signal = makeSignal();

    store.addSignal(signal);
    useSignalStore.getState().acknowledgeSignal(signal.id);

    const state = useSignalStore.getState();
    expect(state.pending).toHaveLength(0);
    expect(state.acknowledged).toHaveLength(1);
    expect(state.acknowledged[0].acknowledged).toBe(true);
  });

  it('getUnacknowledged returns only unacknowledged signals', () => {
    const store = useSignalStore.getState();
    const s1 = makeSignal({ id: createId<'SignalId'>('sig-1') });
    const s2 = makeSignal({ id: createId<'SignalId'>('sig-2') });

    store.addSignal(s1);
    store.addSignal(s2);
    useSignalStore.getState().acknowledgeSignal(s1.id);

    const unack = useSignalStore.getState().getUnacknowledged();
    expect(unack).toHaveLength(1);
    expect(unack[0].id).toBe(s2.id);
  });

  it('adding 6th signal drops oldest unacknowledged', () => {
    const store = useSignalStore.getState();
    const signals: Signal[] = [];

    for (let i = 0; i < 5; i++) {
      const s = makeSignal({ id: createId<'SignalId'>(`sig-${i}`) });
      signals.push(s);
      store.addSignal(s);
    }

    expect(useSignalStore.getState().pending).toHaveLength(5);

    const sixth = makeSignal({ id: createId<'SignalId'>('sig-5') });
    useSignalStore.getState().addSignal(sixth);

    const state = useSignalStore.getState();
    // Still max 5 pending
    expect(state.pending).toHaveLength(5);
    // Oldest was moved to acknowledged
    expect(state.acknowledged).toHaveLength(1);
    expect(state.acknowledged[0].id).toBe(signals[0].id);
    // Newest is in pending
    expect(state.pending[4].id).toBe(sixth.id);
  });

  it('emits signal:generated event on addSignal', () => {
    const handler = vi.fn();
    eventBus.on('signal:generated', handler);

    const signal = makeSignal();
    useSignalStore.getState().addSignal(signal);

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0].payload).toEqual({ signal });
  });

  it('emits signal:acknowledged event on acknowledgeSignal', () => {
    const handler = vi.fn();
    eventBus.on('signal:acknowledged', handler);

    const signal = makeSignal();
    useSignalStore.getState().addSignal(signal);
    useSignalStore.getState().acknowledgeSignal(signal.id);

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0].payload).toMatchObject({
      signal_id: signal.id,
    });
  });

  it('getPending returns pending signals', () => {
    const s1 = makeSignal();
    const s2 = makeSignal();
    useSignalStore.getState().addSignal(s1);
    useSignalStore.getState().addSignal(s2);

    expect(useSignalStore.getState().getPending()).toHaveLength(2);
  });

  it('clear resets all state', () => {
    const signal = makeSignal();
    useSignalStore.getState().addSignal(signal);
    useSignalStore.getState().acknowledgeSignal(signal.id);
    useSignalStore.getState().clear();

    const state = useSignalStore.getState();
    expect(state.pending).toHaveLength(0);
    expect(state.acknowledged).toHaveLength(0);
  });
});
