import { describe, it, expect, beforeEach, vi } from 'vitest';
import { processMessage } from '@/features/consciousness/services/conscious-service';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import { useConsciousnessStore } from '@/features/consciousness/stores/consciousness-store';
import { createSignal } from '@/features/consciousness/services/signal-service';
import { eventBus } from '@/shared/events/event-bus';

// Mock the API client
vi.mock('@/shared/api', () => ({
  apiClient: {
    post: vi.fn(),
  },
}));

import { apiClient } from '@/shared/api';

const mockPost = vi.mocked(apiClient.post);

describe('ConsciousService', () => {
  beforeEach(() => {
    useSignalStore.getState().clear();
    useConsciousnessStore.setState({ interpretations: [], misinterpretationRate: 0.4 });
    eventBus.clear();
    vi.clearAllMocks();
  });

  it('processMessage sends to backend and returns response', async () => {
    mockPost.mockResolvedValue({ reply: 'Hello there', signal_interpretations: [] });

    const result = await processMessage('Hi', 'session-1');

    expect(mockPost).toHaveBeenCalledWith(
      '/api/consciousness/process',
      expect.objectContaining({
        message: 'Hi',
        session_id: 'session-1',
      }),
    );
    expect(result.reply).toBe('Hello there');
  });

  it('processMessage interprets pending signals from backend response', async () => {
    // Add a signal to pending
    const signal = createSignal('sensation', 'warmth', 0.6, 'approach');
    useSignalStore.getState().addSignal(signal);

    mockPost.mockResolvedValue({
      reply: 'I feel warmth too',
      signal_interpretations: [
        {
          signal_id: signal.id as string,
          reading: 'connection seeking',
          confidence: 0.8,
          action: 'integrated',
        },
      ],
    });

    await processMessage('I feel warm', 'session-1');

    // Signal should be acknowledged
    expect(useSignalStore.getState().pending).toHaveLength(0);
    expect(useSignalStore.getState().acknowledged).toHaveLength(1);

    // Interpretation should be recorded
    expect(useConsciousnessStore.getState().interpretations).toHaveLength(1);
    expect(useConsciousnessStore.getState().interpretations[0].conscious_reading).toBe('connection seeking');
  });

  it('processMessage handles no signal_interpretations gracefully', async () => {
    mockPost.mockResolvedValue({ reply: 'Just a reply' });

    const result = await processMessage('Hello', 'session-1');

    expect(result.reply).toBe('Just a reply');
    expect(useConsciousnessStore.getState().interpretations).toHaveLength(0);
  });
});
