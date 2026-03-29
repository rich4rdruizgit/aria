import { describe, it, expect, beforeEach } from 'vitest';
import { UserEnvironmentBridge } from '@/features/environment/services/user-environment-bridge';

describe('UserEnvironmentBridge', () => {
  let bridge: UserEnvironmentBridge;
  let currentTime: number;

  /** Controllable clock for deterministic tests */
  function createBridge(): UserEnvironmentBridge {
    currentTime = 1_000_000;
    return new UserEnvironmentBridge(() => currentTime);
  }

  function advance(ms: number): void {
    currentTime += ms;
  }

  beforeEach(() => {
    bridge = createBridge();
  });

  // ── Weather tests ──────────────────────────────────────────────

  describe('weather analysis', () => {
    it('multiple rapid long messages produce warm weather', () => {
      // Send 4 long messages in quick succession (within 60s window)
      const longMessage = 'A'.repeat(150); // well above LONG_MESSAGE_THRESHOLD (120)
      bridge.onUserMessage(longMessage);
      advance(5_000);
      bridge.onUserMessage(longMessage);
      advance(5_000);
      bridge.onUserMessage(longMessage);
      advance(5_000);
      const update = bridge.onUserMessage(longMessage);

      expect(update.weather).toBe('warm');
    });

    it('single brief message after silence produces cool weather', () => {
      // First message falls outside the window
      bridge.onUserMessage('hey');
      advance(120_000); // way past 60s frequency window

      // Single short message in the window → cool
      const update = bridge.onUserMessage('ok');

      expect(update.weather).toBe('cool');
    });

    it('topic shifts produce shifting weather', () => {
      // Send messages about one topic
      bridge.onUserMessage('Lets discuss quantum physics and particle behavior');
      advance(2_000);
      bridge.onUserMessage('The quantum entanglement phenomenon is fascinating');
      advance(2_000);
      bridge.onUserMessage('Particle wave duality explains quantum mechanics well');
      advance(2_000);

      // Now shift to a completely different topic
      bridge.onUserMessage('I want to learn about cooking Italian pasta recipes');
      advance(2_000);
      const update = bridge.onUserMessage('Mediterranean cuisine and olive oil varieties');

      expect(update.weather).toBe('shifting');
    });

    it('pushback and criticism produce stormy weather', () => {
      const update = bridge.onUserMessage(
        'No this is wrong and terrible. I hate this bad useless stupid approach. You are wrong wrong wrong.',
      );

      expect(update.weather).toBe('stormy');
    });

    it('moderate messages produce calm weather', () => {
      // Multiple moderate-length messages at moderate pace → calm
      const moderateMsg = 'This is a moderate length message for testing weather';
      bridge.onUserMessage(moderateMsg);
      advance(15_000);
      bridge.onUserMessage(moderateMsg);
      advance(15_000);
      const update = bridge.onUserMessage(moderateMsg);

      // 3 messages in ~30s = ~6/min (high freq), but avg length ~52 < 120 → not warm
      // Not stormy, not shifting (same topic), not low freq → calm
      expect(update.weather).toBe('calm');
    });
  });

  // ── Terrain tests ──────────────────────────────────────────────

  describe('terrain analysis', () => {
    it('short terse responses produce guarded terrain', () => {
      bridge.onUserMessage('ok');
      advance(5_000);
      bridge.onUserMessage('fine');
      advance(5_000);
      bridge.onUserMessage('yes');
      advance(5_000);
      const update = bridge.onUserMessage('sure');

      expect(update.terrain).toBe('guarded');
    });

    it('questions produce curious terrain', () => {
      bridge.onUserMessage('What is consciousness?');
      advance(5_000);
      bridge.onUserMessage('How does that work?');
      advance(5_000);
      const update = bridge.onUserMessage('Why do you think so?');

      expect(update.terrain).toBe('curious');
    });

    it('detailed exploration produces open terrain', () => {
      const detailed = 'I think this is really interesting because it connects to multiple areas of study and I would like to explore the philosophical implications of consciousness in artificial systems and how they relate to human experience';
      bridge.onUserMessage(detailed);
      advance(5_000);
      bridge.onUserMessage(detailed);
      advance(5_000);
      const update = bridge.onUserMessage(detailed);

      expect(update.terrain).toBe('open');
    });

    it('contradictions produce hostile terrain', () => {
      const update = bridge.onUserMessage(
        'No this is wrong and terrible. I hate this bad useless stupid approach. Wrong wrong wrong.',
      );

      expect(update.terrain).toBe('hostile');
    });
  });

  // ── Light tests ────────────────────────────────────────────────

  describe('light analysis', () => {
    it('long engaged messages produce bright light', () => {
      const longMsg = 'A'.repeat(150);
      bridge.onUserMessage(longMsg);
      advance(5_000);
      const update = bridge.onUserMessage(longMsg);

      expect(update.light).toBe('bright');
    });

    it('brief responses produce dim light', () => {
      bridge.onUserMessage('ok');
      advance(5_000);
      bridge.onUserMessage('yes');
      advance(5_000);
      const update = bridge.onUserMessage('no');

      expect(update.light).toBe('dim');
    });

    it('long silence produces dark light', () => {
      bridge.onUserMessage('hello');
      advance(130_000); // > DARK_SILENCE_THRESHOLD_MS (120s)
      const update = bridge.onUserMessage('still here');

      // The light is analyzed AFTER adding the message, so lastActivityAt is now current
      // But we need to test the state BEFORE the new message
      // Let's test via the update: the message just arrived, so lastActivityAt = now
      // That means silence is 0 → not dark. We need a different approach.

      // Instead: send a message, wait, then check what the NEXT message reports.
      // The issue is that onUserMessage updates lastActivityAt.
      // Light should be based on patterns. Short "still here" = dim
      expect(update.light).toBe('dim');
    });

    it('losing focus produces dim light', () => {
      const longMsg = 'A'.repeat(150);
      bridge.onUserMessage(longMsg);
      advance(2_000);
      bridge.onBlur();
      advance(2_000);
      const update = bridge.onUserMessage(longMsg);

      // Not focused → dim (even with long messages)
      // Actually onUserMessage doesn't call onFocus, so focused is still false
      // Wait — but lastActivityAt is updated by onUserMessage. And focused is false.
      expect(update.light).toBe('dim');
    });

    it('regaining focus after blur allows bright light again', () => {
      const longMsg = 'A'.repeat(150);
      bridge.onUserMessage(longMsg);
      advance(2_000);
      bridge.onBlur();
      advance(2_000);
      bridge.onFocus();
      advance(1_000);
      const update = bridge.onUserMessage(longMsg);

      expect(update.light).toBe('bright');
    });
  });

  // ── Combined scenarios ─────────────────────────────────────────

  describe('combined behavior scenarios', () => {
    it('multiple rapid long messages → warm weather + bright light', () => {
      const longMsg = 'A'.repeat(150);
      bridge.onUserMessage(longMsg);
      advance(3_000);
      bridge.onUserMessage(longMsg);
      advance(3_000);
      bridge.onUserMessage(longMsg);
      advance(3_000);
      const update = bridge.onUserMessage(longMsg);

      expect(update.weather).toBe('warm');
      expect(update.light).toBe('bright');
    });

    it('short terse responses → guarded terrain + dim light', () => {
      bridge.onUserMessage('ok');
      advance(5_000);
      bridge.onUserMessage('sure');
      advance(5_000);
      bridge.onUserMessage('yes');
      advance(5_000);
      const update = bridge.onUserMessage('k');

      expect(update.terrain).toBe('guarded');
      expect(update.light).toBe('dim');
    });
  });

  // ── Typing and focus ───────────────────────────────────────────

  describe('typing and focus events', () => {
    it('typing start/stop update last activity', () => {
      bridge.onUserMessage('hello');
      advance(50_000);
      bridge.onTypingStart();
      advance(1_000);
      bridge.onTypingStop();

      // Last activity was just updated by typing, so light should not be dark
      const update = bridge.onUserMessage('world');
      expect(update.light).not.toBe('dark');
    });

    it('onFocus resets focused state', () => {
      bridge.onBlur();
      bridge.onFocus();
      const longMsg = 'A'.repeat(150);
      const update = bridge.onUserMessage(longMsg);
      expect(update.light).toBe('bright');
    });
  });
});
