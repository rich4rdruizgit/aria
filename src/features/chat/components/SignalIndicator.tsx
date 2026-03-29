import type { CSSProperties } from 'react';

interface SignalIndicatorProps {
  /** Number of pending (unacknowledged) signals */
  pendingCount: number;
  /** Whether signals are actively being processed */
  processing?: boolean;
}

/**
 * Ambient visual indicator for pending subconscious signals.
 * Purely visual — no text. A pulsing dot that glows when signals
 * are waiting to be acknowledged, fades when none are pending.
 */
export function SignalIndicator({ pendingCount, processing = false }: SignalIndicatorProps) {
  const active = pendingCount > 0;
  const intensity = Math.min(pendingCount / 5, 1);

  return (
    <div style={styles.container}>
      {/* Core dot */}
      <div
        style={{
          ...styles.dot,
          background: active
            ? `var(--aria-violet)`
            : 'var(--aria-border)',
          boxShadow: active
            ? `0 0 ${6 + intensity * 10}px var(--aria-violet)`
            : 'none',
          animation: active
            ? `pulse-glow ${1.2 - intensity * 0.4}s ease-in-out infinite`
            : 'none',
          opacity: active ? 0.7 + intensity * 0.3 : 0.2,
        }}
      />

      {/* Outer ring — only when processing */}
      {processing && (
        <div
          style={{
            ...styles.ring,
            animation: 'subcflicker 0.8s ease-in-out infinite',
          }}
        />
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  container: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '16px',
    height: '16px',
  },
  dot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    transition: 'all 0.6s var(--aria-ease-smooth)',
  },
  ring: {
    position: 'absolute',
    width: '14px',
    height: '14px',
    borderRadius: '50%',
    border: '1px solid var(--aria-violet-darker)',
    opacity: 0.4,
  },
};
