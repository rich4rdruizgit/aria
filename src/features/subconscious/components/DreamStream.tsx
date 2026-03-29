/**
 * ARIA — DreamStream
 *
 * Displays the last 3 subconscious signals as poetic fragments.
 * This is what makes ARIA feel alive — visible inner life.
 * Signals fade in and pulse softly, like thoughts surfacing from deep water.
 */

import { type CSSProperties, useEffect, useState } from 'react';
import { useSignalStore } from '@/features/consciousness/stores/signal-store';
import type { Signal } from '@/features/consciousness/types/signal.types';

const FORM_GLYPHS: Record<string, string> = {
  image: '\u25C9',
  sensation: '\u223F',
  fragment: '\u2026',
  echo: '\u21BA',
  tension: '\u2194',
  pull: '\u2193',
};

const VALENCE_COLORS: Record<string, string> = {
  approach: '#6366f1',
  withdraw: '#a855f7',
  freeze: '#64748b',
  ambivalent: '#8b5cf6',
};

interface FadingSignal {
  signal: Signal;
  opacity: number;
  age: number;
}

export function DreamStream() {
  const pending = useSignalStore((s) => s.pending);
  const acknowledged = useSignalStore((s) => s.acknowledged);
  const [fadingSignals, setFadingSignals] = useState<FadingSignal[]>([]);

  // Combine and take last 3 signals
  const allSignals = [...acknowledged, ...pending];
  const recentSignals = allSignals.slice(-3);

  // Update fading signals when new ones arrive
  useEffect(() => {
    setFadingSignals(
      recentSignals.map((signal, i) => ({
        signal,
        opacity: 0.4 + (i + 1) * 0.2, // newer = more visible
        age: recentSignals.length - i,
      })),
    );
  }, [pending.length, acknowledged.length]);

  if (recentSignals.length === 0) {
    return (
      <div style={styles.container}>
        <div style={styles.label}>{'\u25C8'} FLUJO SUBCONSCIENTE</div>
        <div style={styles.empty}>
          <span style={styles.emptyGlyph}>{'\u223F'}</span>
          <span style={styles.emptyText}>silencio interior</span>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.label}>{'\u25C8'} FLUJO SUBCONSCIENTE</div>
      <div style={styles.streamList}>
        {fadingSignals.map((fs) => (
          <DreamFragment key={fs.signal.id} fading={fs} />
        ))}
      </div>
    </div>
  );
}

function DreamFragment({ fading }: { fading: FadingSignal }) {
  const { signal, opacity } = fading;
  const glyph = FORM_GLYPHS[signal.form] || '\u2022';
  const color = VALENCE_COLORS[signal.valence] || '#8b5cf6';

  const intensityBar = Math.round(signal.intensity * 4);
  const intensityGlyph = '\u2581'.repeat(intensityBar) + '\u2581'.repeat(4 - intensityBar).replace(/\u2581/g, ' ');

  return (
    <div
      style={{
        ...styles.fragment,
        opacity,
        borderLeftColor: color,
      }}
    >
      <div style={styles.fragmentHeader}>
        <span style={{ ...styles.formGlyph, color }}>{glyph}</span>
        <span style={styles.formLabel}>{signal.form}</span>
        <span style={styles.intensityBar}>{intensityGlyph}</span>
      </div>
      <div style={styles.fragmentContent}>
        {signal.content}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  container: {
    padding: '16px',
    borderBottom: '1px solid var(--aria-border)',
  },
  label: {
    fontSize: '10px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.25em',
    marginBottom: '12px',
  },
  streamList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  fragment: {
    padding: '10px 12px',
    borderLeft: '2px solid',
    background: 'rgba(99, 102, 241, 0.08)',
    borderRadius: '0 3px 3px 0',
    transition: 'opacity 1.5s ease-in-out',
  },
  fragmentHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    marginBottom: '4px',
  },
  formGlyph: {
    fontSize: '11px',
  },
  formLabel: {
    fontSize: '10px',
    color: '#a78bfa',
    letterSpacing: '0.15em',
    textTransform: 'uppercase' as const,
  },
  intensityBar: {
    fontSize: '9px',
    color: '#7c3aed',
    fontFamily: 'var(--aria-font-mono)',
    marginLeft: 'auto',
  },
  fragmentContent: {
    fontSize: '12px',
    color: '#c4b5fd',
    fontStyle: 'italic',
    lineHeight: '1.5',
    fontFamily: 'var(--aria-font-mono)',
  },
  empty: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 0',
  },
  emptyGlyph: {
    fontSize: '14px',
    color: 'var(--aria-text-label)',
    opacity: 0.4,
  },
  emptyText: {
    fontSize: '11px',
    color: 'var(--aria-text-label)',
    fontStyle: 'italic',
    opacity: 0.4,
  },
};
