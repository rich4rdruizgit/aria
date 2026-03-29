import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventBus } from '@/shared/events/event-bus';
import type { BusEvent, EventPayloadMap } from '@/shared/events/event.types';
import type { Timestamp } from '@/types/common';

describe('EventBus', () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
  });

  it('delivers events to subscribers', () => {
    const handler = vi.fn();
    bus.on('user:message', handler);

    bus.emit('user:message', {
      content: 'hello',
      timestamp: Date.now() as Timestamp,
    });

    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0]).toMatchObject({
      type: 'user:message',
      payload: { content: 'hello' },
    });
  });

  it('returns an unsubscribe function from on()', () => {
    const handler = vi.fn();
    const unsub = bus.on('signal:generated', handler);

    unsub();

    bus.emit('signal:generated', {
      signal: {} as EventPayloadMap['signal:generated']['signal'],
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('off() removes a specific handler', () => {
    const h1 = vi.fn();
    const h2 = vi.fn();

    bus.on('compass:updated', h1);
    bus.on('compass:updated', h2);
    bus.off('compass:updated', h1);

    bus.emit('compass:updated', {
      delta: {} as EventPayloadMap['compass:updated']['delta'],
      new_angle: 90,
      new_magnitude: 0.5,
    });

    expect(h1).not.toHaveBeenCalled();
    expect(h2).toHaveBeenCalledOnce();
  });

  it('once() fires handler exactly once', () => {
    const handler = vi.fn();
    bus.once('session:connect', handler);

    const payload = { session_id: 's1', timestamp: Date.now() as Timestamp };
    bus.emit('session:connect', payload);
    bus.emit('session:connect', payload);

    expect(handler).toHaveBeenCalledOnce();
  });

  it('once() returns an unsubscribe function that prevents firing', () => {
    const handler = vi.fn();
    const unsub = bus.once('session:connect', handler);

    unsub();

    bus.emit('session:connect', {
      session_id: 's1',
      timestamp: Date.now() as Timestamp,
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('does not throw when emitting with no listeners', () => {
    expect(() => {
      bus.emit('user:silence', {
        duration_ms: 5000,
        timestamp: Date.now() as Timestamp,
      });
    }).not.toThrow();
  });

  it('isolates event types — handlers only receive their subscribed type', () => {
    const messageHandler = vi.fn();
    const silenceHandler = vi.fn();

    bus.on('user:message', messageHandler);
    bus.on('user:silence', silenceHandler);

    bus.emit('user:message', {
      content: 'test',
      timestamp: Date.now() as Timestamp,
    });

    expect(messageHandler).toHaveBeenCalledOnce();
    expect(silenceHandler).not.toHaveBeenCalled();
  });

  it('handler errors do not break other handlers', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const badHandler = vi.fn(() => { throw new Error('boom'); });
    const goodHandler = vi.fn();

    bus.on('user:message', badHandler);
    bus.on('user:message', goodHandler);

    bus.emit('user:message', {
      content: 'test',
      timestamp: Date.now() as Timestamp,
    });

    expect(badHandler).toHaveBeenCalled();
    expect(goodHandler).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('clear() removes all listeners', () => {
    const handler = vi.fn();
    bus.on('user:message', handler);
    bus.on('session:connect', handler);

    bus.clear();

    bus.emit('user:message', { content: 'x', timestamp: Date.now() as Timestamp });
    bus.emit('session:connect', { session_id: 's', timestamp: Date.now() as Timestamp });

    expect(handler).not.toHaveBeenCalled();
  });
});
