import { describe, it, expect, beforeEach } from 'vitest';
import { useUIStore } from '@/features/consciousness/stores/ui-store';

describe('UIStore', () => {
  beforeEach(() => {
    useUIStore.setState({
      currentView: 'chat',
      processing: false,
      subActive: false,
    });
  });

  it('defaults to chat view, not processing, sub inactive', () => {
    const state = useUIStore.getState();
    expect(state.currentView).toBe('chat');
    expect(state.processing).toBe(false);
    expect(state.subActive).toBe(false);
  });

  it('setView switches current view', () => {
    useUIStore.getState().setView('architecture');
    expect(useUIStore.getState().currentView).toBe('architecture');

    useUIStore.getState().setView('chat');
    expect(useUIStore.getState().currentView).toBe('chat');
  });

  it('setProcessing toggles processing flag', () => {
    useUIStore.getState().setProcessing(true);
    expect(useUIStore.getState().processing).toBe(true);

    useUIStore.getState().setProcessing(false);
    expect(useUIStore.getState().processing).toBe(false);
  });

  it('setSubActive toggles subconscious activity flag', () => {
    useUIStore.getState().setSubActive(true);
    expect(useUIStore.getState().subActive).toBe(true);

    useUIStore.getState().setSubActive(false);
    expect(useUIStore.getState().subActive).toBe(false);
  });
});
