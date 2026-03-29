import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useEnvironmentStore } from '@/features/environment/stores/environment-store';
import { eventBus } from '@/shared/events/event-bus';
import type { SessionId } from '@/types/common';
import { createId, createTimestamp } from '@/types/common';

describe('EnvironmentStore', () => {
  beforeEach(() => {
    useEnvironmentStore.getState().reset();
    eventBus.clear();
  });

  // ── Default state ──────────────────────────────────────────────

  it('initializes with default environment state', () => {
    const { environment } = useEnvironmentStore.getState();
    expect(environment.presence).toBe('active');
    expect(environment.weather).toBe('calm');
    expect(environment.terrain).toBe('unknown');
    expect(environment.light).toBe('dim');
  });

  it('initializes with null session', () => {
    expect(useEnvironmentStore.getState().session).toBeNull();
  });

  // ── Presence decay (ENV-02) ────────────────────────────────────

  it('decays presence: active → passive after 30s', () => {
    const store = useEnvironmentStore.getState();
    expect(store.environment.presence).toBe('active');

    // Tick 30 seconds
    useEnvironmentStore.getState().tickPresence(30_000);

    const updated = useEnvironmentStore.getState();
    expect(updated.environment.presence).toBe('passive');
  });

  it('decays presence: passive → fading after 60s', () => {
    // First decay to passive
    useEnvironmentStore.getState().tickPresence(30_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('passive');

    // Then decay to fading after 60s more
    useEnvironmentStore.getState().tickPresence(60_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('fading');
  });

  it('decays presence: fading → absent after 120s', () => {
    // Decay to passive
    useEnvironmentStore.getState().tickPresence(30_000);
    // Decay to fading
    useEnvironmentStore.getState().tickPresence(60_000);
    // Decay to absent
    useEnvironmentStore.getState().tickPresence(120_000);

    expect(useEnvironmentStore.getState().environment.presence).toBe('absent');
  });

  it('does not decay past absent', () => {
    // Decay all the way to absent
    useEnvironmentStore.getState().tickPresence(30_000);
    useEnvironmentStore.getState().tickPresence(60_000);
    useEnvironmentStore.getState().tickPresence(120_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('absent');

    // Further ticks should not change anything
    useEnvironmentStore.getState().tickPresence(120_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('absent');
  });

  it('accumulates time across multiple ticks before decaying', () => {
    // Tick 10s three times = 30s total → should decay
    useEnvironmentStore.getState().tickPresence(10_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('active');
    useEnvironmentStore.getState().tickPresence(10_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('active');
    useEnvironmentStore.getState().tickPresence(10_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('passive');
  });

  // ── Presence reset on user message (ENV-02) ────────────────────

  it('resets to active on user activity', () => {
    // Decay to passive
    useEnvironmentStore.getState().tickPresence(30_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('passive');

    // User activity resets to active
    useEnvironmentStore.getState().updatePresence(true);
    expect(useEnvironmentStore.getState().environment.presence).toBe('active');
  });

  it('resets to active from fading on user activity', () => {
    useEnvironmentStore.getState().tickPresence(30_000);
    useEnvironmentStore.getState().tickPresence(60_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('fading');

    useEnvironmentStore.getState().updatePresence(true);
    expect(useEnvironmentStore.getState().environment.presence).toBe('active');
  });

  it('resets to active from absent on user activity', () => {
    useEnvironmentStore.getState().tickPresence(30_000);
    useEnvironmentStore.getState().tickPresence(60_000);
    useEnvironmentStore.getState().tickPresence(120_000);
    expect(useEnvironmentStore.getState().environment.presence).toBe('absent');

    useEnvironmentStore.getState().updatePresence(true);
    expect(useEnvironmentStore.getState().environment.presence).toBe('active');
  });

  // ── Weather from conversation metrics (ENV-03) ─────────────────

  it('updates weather and recalculates habitability', () => {
    useEnvironmentStore.getState().updateWeather('warm');
    expect(useEnvironmentStore.getState().environment.weather).toBe('warm');

    useEnvironmentStore.getState().updateWeather('stormy');
    expect(useEnvironmentStore.getState().environment.weather).toBe('stormy');
  });

  it('updates terrain and recalculates habitability', () => {
    useEnvironmentStore.getState().updateTerrain('open');
    expect(useEnvironmentStore.getState().environment.terrain).toBe('open');
  });

  it('updates light and recalculates habitability', () => {
    useEnvironmentStore.getState().updateLight('bright');
    expect(useEnvironmentStore.getState().environment.light).toBe('bright');
  });

  // ── Habitability index (ENV-07) ────────────────────────────────

  it('returns low habitability (<0.3) when stormy+hostile+dark+absent', () => {
    useEnvironmentStore.getState().updateWeather('stormy');
    useEnvironmentStore.getState().updateTerrain('hostile');
    useEnvironmentStore.getState().updateLight('dark');
    // Decay presence to absent — active presence alone keeps habitability above 0.3
    useEnvironmentStore.getState().tickPresence(30_000);
    useEnvironmentStore.getState().tickPresence(60_000);
    useEnvironmentStore.getState().tickPresence(120_000);

    const hab = useEnvironmentStore.getState().calculateHabitability();
    // 0*0.3 + 0.1*0.25 + 0.1*0.25 + 0.1*0.2 = 0.07
    expect(hab).toBeLessThan(0.3);
  });

  it('returns high habitability (>0.7) when warm+open+bright with active presence', () => {
    useEnvironmentStore.getState().updateWeather('warm');
    useEnvironmentStore.getState().updateTerrain('open');
    useEnvironmentStore.getState().updateLight('bright');

    const hab = useEnvironmentStore.getState().calculateHabitability();
    expect(hab).toBeGreaterThan(0.7);
  });

  it('habitability decreases as presence decays', () => {
    useEnvironmentStore.getState().updateWeather('warm');
    useEnvironmentStore.getState().updateTerrain('open');
    useEnvironmentStore.getState().updateLight('bright');

    const habActive = useEnvironmentStore.getState().calculateHabitability();

    // Decay to passive
    useEnvironmentStore.getState().tickPresence(30_000);
    const habPassive = useEnvironmentStore.getState().calculateHabitability();

    expect(habPassive).toBeLessThan(habActive);
  });

  // ── Events (ENV-04) ────────────────────────────────────────────

  it('emits environment:changed when presence changes', () => {
    const handler = vi.fn();
    eventBus.on('environment:changed', handler);

    // Decay to passive
    useEnvironmentStore.getState().tickPresence(30_000);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'environment:changed',
        payload: expect.objectContaining({
          changed_fields: ['presence'],
        }),
      }),
    );
  });

  it('emits environment:changed when weather changes', () => {
    const handler = vi.fn();
    eventBus.on('environment:changed', handler);

    useEnvironmentStore.getState().updateWeather('stormy');

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          changed_fields: ['weather'],
        }),
      }),
    );
  });

  it('does not emit when weather is set to same value', () => {
    const handler = vi.fn();
    // Default is calm
    eventBus.on('environment:changed', handler);
    useEnvironmentStore.getState().updateWeather('calm');
    expect(handler).not.toHaveBeenCalled();
  });

  it('emits environment:changed when terrain changes', () => {
    const handler = vi.fn();
    eventBus.on('environment:changed', handler);

    useEnvironmentStore.getState().updateTerrain('open');

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('emits environment:changed when light changes', () => {
    const handler = vi.fn();
    eventBus.on('environment:changed', handler);

    useEnvironmentStore.getState().updateLight('bright');

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('emits when presence resets to active from another state', () => {
    // Decay first
    useEnvironmentStore.getState().tickPresence(30_000);

    const handler = vi.fn();
    eventBus.on('environment:changed', handler);

    useEnvironmentStore.getState().updatePresence(true);

    expect(handler).toHaveBeenCalledTimes(1);
  });

  // ── Session management ─────────────────────────────────────────

  it('starts and ends sessions', () => {
    const sessionId = createId<'SessionId'>('test-session');
    useEnvironmentStore.getState().startSession(sessionId);

    expect(useEnvironmentStore.getState().session).not.toBeNull();
    expect(useEnvironmentStore.getState().session!.id).toBe(sessionId);

    useEnvironmentStore.getState().endSession();
    expect(useEnvironmentStore.getState().session).toBeNull();
  });

  it('records session events', () => {
    const sessionId = createId<'SessionId'>('test-session');
    useEnvironmentStore.getState().startSession(sessionId);

    useEnvironmentStore.getState().recordEvent({
      id: 'evt-1',
      type: 'connect',
      timestamp: createTimestamp(),
      metadata: {},
    });

    const session = useEnvironmentStore.getState().session!;
    expect(session.events).toHaveLength(1);
    expect(session.events[0].type).toBe('connect');
  });
});
