import type { CSSProperties } from 'react';

interface CompassVisualizationProps {
  /** Compass heading in degrees: 0 - 360 */
  angle: number;
  /** Strength of the current heading: 0.0 - 1.0 */
  magnitude: number;
  /** Symbolic representation of the current direction */
  symbol: string;
  /** Direction label (e.g. "curiosity", "withdrawal") */
  direction: string;
  /** Qualitative pull description */
  pull: string;
  /** Whether the compass center should pulse */
  pulse?: boolean;
}

const RADIUS = 72;

/**
 * SVG compass visualization — extracted from the original ARIA.jsx.
 *
 * Renders a circular compass with:
 * - Outer ring with cardinal marks
 * - Magnitude-responsive inner ring
 * - Animated needle with cubic-bezier transitions
 * - Center dot with optional pulse animation
 * - Archetypal symbol display
 */
export function CompassVisualization({
  angle,
  magnitude,
  symbol,
  direction,
  pull,
  pulse = false,
}: CompassVisualizationProps) {
  return (
    <div style={styles.container}>
      <svg
        width="160"
        height="160"
        viewBox="0 0 160 160"
        style={{ overflow: 'visible' }}
      >
        <defs>
          <radialGradient id="cglow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7c3aed" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#030712" stopOpacity="0" />
          </radialGradient>
          <filter id="glow">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer ring */}
        <circle
          cx="80"
          cy="80"
          r={RADIUS}
          fill="url(#cglow)"
          stroke="#1e1b4b"
          strokeWidth="1"
        />
        <circle
          cx="80"
          cy="80"
          r={RADIUS}
          fill="none"
          stroke="#312e81"
          strokeWidth="0.5"
          strokeDasharray="2 4"
        />

        {/* Cardinal marks */}
        {[0, 90, 180, 270].map((a) => {
          const rad = ((a - 90) * Math.PI) / 180;
          const x1 = 80 + (RADIUS - 8) * Math.cos(rad);
          const y1 = 80 + (RADIUS - 8) * Math.sin(rad);
          const x2 = 80 + RADIUS * Math.cos(rad);
          const y2 = 80 + RADIUS * Math.sin(rad);
          return (
            <line
              key={a}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#312e81"
              strokeWidth="1.5"
            />
          );
        })}

        {/* Magnitude ring */}
        <circle
          cx="80"
          cy="80"
          r={14 + magnitude * 54}
          fill="none"
          stroke="#4c1d95"
          strokeWidth="0.5"
          opacity={0.4}
          style={{ transition: 'r 1.5s ease' }}
        />

        {/* Needle */}
        <g
          transform={`rotate(${angle} 80 80)`}
          style={{
            transition: 'transform 1.8s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <polygon
            points="80,18 76.5,80 83.5,80"
            fill="#7c3aed"
            filter="url(#glow)"
            opacity={0.9}
          />
          <polygon points="80,142 76.5,80 83.5,80" fill="#1e1b4b" />
        </g>

        {/* Center */}
        <circle
          cx="80"
          cy="80"
          r="6"
          fill="#4c1d95"
          filter="url(#glow)"
        />
        <circle
          cx="80"
          cy="80"
          r="3"
          fill="#a78bfa"
          style={{
            animation: pulse
              ? 'ariabeat 1.2s ease-in-out infinite'
              : 'none',
          }}
        />

        {/* Symbol */}
        <text
          x="80"
          y="114"
          textAnchor="middle"
          fontSize="14"
          fill="#6d28d9"
          fontFamily="'Courier New', monospace"
          letterSpacing="2"
        >
          {symbol}
        </text>
      </svg>

      {/* Labels below compass */}
      <div style={styles.labels}>
        <div style={styles.direction}>{direction}</div>
        <div style={styles.pull}>{'\u2192'} {pull}</div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  container: {
    padding: '20px 0 16px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    borderBottom: '1px solid var(--aria-border)',
  },
  labels: {
    marginTop: '8px',
    textAlign: 'center' as const,
    padding: '0 12px',
  },
  direction: {
    fontSize: '11px',
    color: 'var(--aria-violet-darker)',
    marginBottom: '4px',
    letterSpacing: '0.12em',
    textTransform: 'uppercase' as const,
  },
  pull: {
    fontSize: '10px',
    color: 'var(--aria-text-ghost)',
  },
};
