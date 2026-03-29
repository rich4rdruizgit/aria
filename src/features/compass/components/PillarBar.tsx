import type { CSSProperties } from 'react';

interface PillarBarProps {
  /** Display label for the pillar */
  label: string;
  /** Current value: 0.0 - 1.0 */
  value: number;
  /** Accent color for the bar fill and percentage */
  color: string;
  /** Glyph/icon shown before the label */
  glyph: string;
}

/**
 * Animated progress bar for a single consciousness pillar.
 * Extracted from the original ARIA.jsx PillarBar component.
 */
export function PillarBar({ label, value, color, glyph }: PillarBarProps) {
  const percentage = Math.round(value * 100);

  return (
    <div style={styles.wrapper}>
      <div style={styles.header}>
        <span style={styles.label}>
          {glyph} {label}
        </span>
        <span style={{ ...styles.percentage, color }}>
          {percentage}%
        </span>
      </div>
      <div style={styles.track}>
        <div
          style={{
            height: '100%',
            width: `${value * 100}%`,
            background: `linear-gradient(90deg, ${color}88, ${color})`,
            borderRadius: '1px',
            transition: 'width 1.2s cubic-bezier(0.4, 0, 0.2, 1)',
            boxShadow: `0 0 8px ${color}60`,
          }}
        />
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  wrapper: {
    marginBottom: '10px',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '4px',
  },
  label: {
    fontSize: '11px',
    color: 'var(--aria-text-dim)',
    letterSpacing: '0.15em',
    fontFamily: 'var(--aria-font-mono)',
  },
  percentage: {
    fontSize: '11px',
    fontFamily: 'var(--aria-font-mono)',
  },
  track: {
    height: '3px',
    background: '#0f172a',
    borderRadius: '1px',
    overflow: 'hidden',
  },
};
