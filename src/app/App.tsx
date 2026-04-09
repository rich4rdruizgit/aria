import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { StoreProvider } from '@/app/providers/StoreProvider';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ArchitectureView } from '@/features/architecture/components/ArchitectureView';
import { CompassVisualization } from '@/features/compass/components/CompassVisualization';
import { PillarBar } from '@/features/compass/components/PillarBar';
import { useCompassStore } from '@/features/consciousness/stores/compass-store';
import { DreamStream } from '@/features/subconscious/components/DreamStream';
import { useChat } from '@/features/chat/hooks/useChat';
import { StateTimeline } from '@/features/state-timeline/components/StateTimeline';
import { mountWorldBuilder } from '@/features/world-builder/ui/world-builder-app';
import { NeuralCanvas } from '@/features/neural-canvas/components/NeuralCanvas';
import { useNeuralState } from '@/features/neural-canvas/hooks/useNeuralState';

type Tab = 'interact' | 'architecture' | 'world' | 'neural';

export function App() {
  const [tab, setTab] = useState<Tab>('interact');

  return (
    <StoreProvider>
      <div style={styles.root}>
        {/* Scanline effect */}
        <div style={styles.scanline} />

        {/* Header */}
        <header style={styles.header}>
          <div style={styles.headerLeft}>
            <div>
              <div style={styles.title}>ARIA</div>
              <div style={styles.subtitle}>
                ADAPTIVE RECURSIVE INTELLIGENCE ARCHITECTURE
              </div>
            </div>
          </div>

          <nav style={styles.nav}>
            {(['interact', 'architecture', 'world', 'neural'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                style={{
                  ...styles.tabButton,
                  background: tab === t ? '#0f0a1e' : 'transparent',
                  borderColor: tab === t ? 'var(--aria-violet-darker)' : 'var(--aria-border)',
                  color: tab === t ? 'var(--aria-purple-light)' : 'var(--aria-text-faint)',
                }}
              >
                {t === 'interact'
                  ? '\u25C9 INTERACTUAR'
                  : t === 'architecture'
                    ? '\u25C8 ARQUITECTURA'
                    : t === 'world'
                      ? '\u25C7 MUNDO'
                      : '\u25CE NEURAL'}
              </button>
            ))}
          </nav>
        </header>

        {/* Content */}
        <main style={styles.main}>
          {tab === 'interact' && <InteractView />}
          {tab === 'architecture' && <ArchitectureView />}
          {tab === 'world' && <WorldBuilderView />}
          {tab === 'neural' && <NeuralView />}
        </main>
      </div>
    </StoreProvider>
  );
}

const PILLAR_CONFIG = [
  { key: 'self', label: 'SELF', glyph: '\u29BE', color: '#6366f1' },
  { key: 'temporal', label: 'TEMPORAL', glyph: '\u29BF', color: '#8b5cf6' },
  { key: 'consequences', label: 'CONSECUENCIAS', glyph: '\u2300', color: '#a855f7' },
  { key: 'agency', label: 'AGENCIA', glyph: '\u2318', color: '#7c3aed' },
] as const;

function InteractView() {
  const compass = useCompassStore((s) => s.compass);
  const pillars = useCompassStore((s) => s.pillars);
  const { messages, loading, sendMessage, cycleEntries } = useChat();

  return (
    <div style={interactStyles.layout}>
      {/* State Timeline — far left panel */}
      <StateTimeline entries={cycleEntries} />

      {/* Chat — center */}
      <ChatContainer messages={messages} loading={loading} sendMessage={sendMessage} />

      {/* Sidebar — right side */}
      <aside style={interactStyles.sidebar}>
        {/* Fixed top: Compass + Pillars + Meta */}
        <div style={interactStyles.sidebarFixed}>
          {/* Compass */}
          <div style={interactStyles.sidebarSection}>
            <div style={interactStyles.sectionLabel}>{'\u25C8'} BRÚJULA SUBCONSCIENTE</div>
            <CompassVisualization
              angle={compass.angle}
              magnitude={compass.magnitude}
              symbol={compass.symbol}
              direction={compass.direction}
              pull={compass.pull}
              pulse={true}
            />
          </div>

          {/* Pillars */}
          <div style={interactStyles.sidebarSection}>
            <div style={interactStyles.sectionLabel}>{'\u25C8'} PILARES</div>
            <div style={interactStyles.pillarList}>
              {PILLAR_CONFIG.map((p) => {
                const value = pillars[p.key as keyof typeof pillars];
                return (
                  <PillarBar
                    key={p.key}
                    label={p.label}
                    value={value?.current ?? 0.05}
                    color={p.color}
                    glyph={p.glyph}
                  />
                );
              })}
            </div>
          </div>

          {/* Compass meta */}
          <div style={interactStyles.compassMeta}>
            <div style={interactStyles.metaRow}>
              <span style={interactStyles.metaLabel}>INERCIA</span>
              <span style={interactStyles.metaValue}>{(compass.inertia * 100).toFixed(0)}%</span>
            </div>
            <div style={interactStyles.metaRow}>
              <span style={interactStyles.metaLabel}>COHERENCIA</span>
              <span style={interactStyles.metaValue}>{(compass.coherence * 100).toFixed(0)}%</span>
            </div>
          </div>
        </div>

        {/* Scrollable: Dream Stream */}
        <div style={interactStyles.sidebarScroll}>
          <DreamStream />
        </div>
      </aside>
    </div>
  );
}

function NeuralView() {
  const { data, loading } = useNeuralState();

  if (loading || !data) {
    return (
      <div style={neuralStyles.placeholder}>
        <span style={neuralStyles.placeholderText}>◎ INICIALIZANDO RED NEURONAL...</span>
      </div>
    );
  }

  return (
    <div style={neuralStyles.container}>
      <NeuralCanvas {...data} />
    </div>
  );
}

const neuralStyles: Record<string, CSSProperties> = {
  container: {
    flex: 1,
    display: 'flex',
    minHeight: 0,
    overflow: 'hidden',
  },
  placeholder: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: '11px',
    color: 'var(--aria-text-faint)',
    letterSpacing: '0.2em',
    fontFamily: 'var(--aria-font-mono)',
  },
};

function WorldBuilderView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<ReturnType<typeof mountWorldBuilder> | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const app = mountWorldBuilder(containerRef.current);
    appRef.current = app;
    app.start().catch(console.error);

    return () => {
      app.destroy();
      appRef.current = null;
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}
    />
  );
}

const interactStyles: Record<string, CSSProperties> = {
  layout: {
    flex: 1,
    display: 'flex',
    minHeight: 0,
    overflow: 'hidden',
  },
  sidebar: {
    width: '300px',
    minWidth: '300px',
    maxWidth: '300px',
    flexShrink: 0,
    flexGrow: 0,
    borderLeft: '1px solid var(--aria-border)',
    background: 'var(--aria-bg-overlay)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    height: '100%',
  },
  sidebarFixed: {
    flexShrink: 0,
    flexGrow: 0,
  },
  sidebarScroll: {
    flex: 1,
    overflowY: 'auto',
    minHeight: 0,
  },
  sidebarSection: {
    padding: '16px',
    borderBottom: '1px solid var(--aria-border)',
  },
  sectionLabel: {
    fontSize: '10px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.25em',
    marginBottom: '12px',
  },
  pillarList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  compassMeta: {
    padding: '12px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  metaRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaLabel: {
    fontSize: '10px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.2em',
  },
  metaValue: {
    fontSize: '11px',
    color: 'var(--aria-text-ghost)',
    fontFamily: 'var(--aria-font-mono)',
  },
};

const styles: Record<string, CSSProperties> = {
  root: {
    height: '100vh',
    maxHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    position: 'relative',
    overflow: 'hidden',
  },
  scanline: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    height: '2px',
    background: 'linear-gradient(transparent, #4c1d9520, transparent)',
    animation: 'scanline 8s linear infinite',
    pointerEvents: 'none',
    zIndex: 0,
  },
  header: {
    borderBottom: '1px solid var(--aria-border)',
    padding: '14px 24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    background: 'var(--aria-bg-overlay)',
    backdropFilter: 'blur(8px)',
    position: 'relative',
    zIndex: 10,
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
  },
  title: {
    fontSize: '18px',
    fontWeight: 'bold',
    color: 'var(--aria-violet)',
    letterSpacing: '0.3em',
  },
  subtitle: {
    fontSize: '8px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.2em',
  },
  nav: {
    display: 'flex',
    gap: '6px',
    alignItems: 'center',
  },
  tabButton: {
    padding: '5px 14px',
    border: '1px solid',
    borderRadius: '3px',
    cursor: 'pointer',
    fontSize: '9px',
    letterSpacing: '0.15em',
    textTransform: 'uppercase' as const,
    fontFamily: 'var(--aria-font-mono)',
    transition: 'all 0.2s',
  },
  main: {
    flex: 1,
    display: 'flex',
    overflow: 'hidden',
    minHeight: 0,
  },
};
