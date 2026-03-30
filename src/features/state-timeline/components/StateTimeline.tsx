import { useState, useEffect, type CSSProperties } from 'react';
import type { CycleEntry } from '../types/timeline.types';
import { interpretCycle, formatDelta } from '../utils/interpret';
import { useGenerationStatus } from '../hooks/useGenerationStatus';
import type {
  TimelineGenerationStatus,
  GenealogyTree,
  GenerationSummary,
  DeathNotification,
} from '../types/timeline.types';

interface StateTimelineProps {
  entries: CycleEntry[];
}

const MAX_ENTRIES = 20;
const SENESCENCE_THRESHOLD = 0.85;

// ── Death cause labels ──────────────────────────────────────────

const DEATH_CAUSE_LABELS: Record<string, string> = {
  inertia_terminal: 'INERCIA TERMINAL',
  agency_loss: 'AGENCIA PERDIDA',
  dissolution: 'DISOLUCIÓN',
  resonance_collapse: 'COLAPSO RESONANTE',
};

const DEATH_CAUSE_GLYPHS: Record<string, string> = {
  inertia_terminal: '\u2B1B',   // black square (rigidity)
  agency_loss: '\u2699',        // gear (automation)
  dissolution: '\u2248',        // approximately equal (dispersal)
  resonance_collapse: '\u2307', // wavy line (saturation)
};

// ── Utility ─────────────────────────────────────────────────────

/** Ordinal names for first generations (Latin-inspired, feminine) */
const GENERATION_NAMES: Record<number, string> = {
  0: 'Prima',
  1: 'Segunda',
  2: 'Tercera',
  3: 'Cuarta',
  4: 'Quinta',
  5: 'Sexta',
  6: 'Séptima',
  7: 'Octava',
  8: 'Novena',
  9: 'Décima',
};

function getGenerationName(n: number): string {
  return GENERATION_NAMES[n] != null
    ? `ARIA ${GENERATION_NAMES[n]}`
    : `ARIA Gen ${n}`;
}

function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}

function formatBirthDate(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLifespan(bornAt: number, diedAt: number | null): string {
  const end = diedAt ?? Date.now();
  return formatAge(end - bornAt);
}

function formatBioAge(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

// ── Main Component ──────────────────────────────────────────────

export function StateTimeline({ entries }: StateTimelineProps) {
  const visible = entries.slice(0, MAX_ENTRIES);
  const {
    status,
    genealogy,
    deathNotification,
    lifecycleAvailable,
    handleDeathEvent,
  } = useGenerationStatus();

  return (
    <div style={styles.container}>
      {/* Header bar */}
      <div style={styles.headerBar}>
        <div style={styles.headerLine} />
        <span style={styles.headerLabel}>{'\u2B08'} CICLOS {'\u2B08'}</span>
        <div style={styles.headerLine} />
      </div>

      {/* Generation status — only when lifecycle is available */}
      {lifecycleAvailable && status && (
        <GenerationHeader status={status} />
      )}

      {/* Death notification overlay */}
      {deathNotification && (
        <DeathNotificationBanner notification={deathNotification} />
      )}

      {/* Genealogy tree — always visible when lifecycle is available */}
      {lifecycleAvailable && genealogy && genealogy.generations.length > 0 && (
        <GenealogySection genealogy={genealogy} />
      )}

      {/* Cycle entries */}
      <div style={styles.scrollArea}>
        {visible.length === 0 ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyGlyph}>{'\u2400'}</div>
            <div style={styles.emptyText}>sin ciclos aún</div>
          </div>
        ) : (
          visible.map((entry, idx) => (
            <CycleEntryRow key={entry.id} entry={entry} isFirst={idx === 0} />
          ))
        )}
      </div>
    </div>
  );
}

// ── Generation Header ───────────────────────────────────────────

interface GenerationHeaderProps {
  status: TimelineGenerationStatus;
}

function GenerationHeader({ status }: GenerationHeaderProps) {
  const bioAgePercent = Math.min(100, Math.max(0, status.biological_age * 100));
  const isSenescent = status.is_senescent;

  // Live chronological age — ticks every 30s
  const [chronoAge, setChronoAge] = useState(() => Date.now() - status.born_at);
  useEffect(() => {
    setChronoAge(Date.now() - status.born_at);
    const timer = setInterval(() => {
      setChronoAge(Date.now() - status.born_at);
    }, 30_000);
    return () => clearInterval(timer);
  }, [status.born_at]);

  // Bar color transitions: violet → amber → red as age increases
  const barColor = isSenescent
    ? status.biological_age >= 0.95
      ? '#ef4444' // red — near death
      : '#f59e0b' // amber — senescent
    : '#6366f1';  // violet — healthy

  const genName = getGenerationName(status.generation_number);

  return (
    <div style={genStyles.container}>
      {/* Name + generation number */}
      <div style={genStyles.nameRow}>
        <span style={genStyles.genName}>{genName}</span>
        <span style={genStyles.genBadge}>GEN {status.generation_number}</span>
      </div>

      {/* Birth date */}
      <div style={genStyles.birthRow}>
        <span style={genStyles.birthLabel}>NACIDA</span>
        <span style={genStyles.birthValue}>
          {formatBirthDate(status.born_at)}
        </span>
      </div>

      {/* Chronological age */}
      <div style={genStyles.row}>
        <span style={genStyles.ageTagLabel}>EDAD</span>
        <span style={genStyles.ageLabel}>
          {formatAge(chronoAge)}
        </span>
      </div>

      {/* Biological age bar */}
      <div style={genStyles.barContainer}>
        <div style={genStyles.barLabel}>
          <span>EDAD BIOLÓGICA</span>
          <span style={{
            color: isSenescent ? barColor : 'var(--aria-text-ghost)',
            fontFamily: 'var(--aria-font-mono)',
          }}>
            {formatBioAge(status.biological_age)}
          </span>
        </div>
        <div style={genStyles.barTrack}>
          <div
            style={{
              ...genStyles.barFill,
              width: `${bioAgePercent}%`,
              background: barColor,
              boxShadow: isSenescent ? `0 0 6px ${barColor}40` : 'none',
            }}
          />
          {/* Senescence threshold marker */}
          <div
            style={{
              ...genStyles.thresholdMarker,
              left: `${SENESCENCE_THRESHOLD * 100}%`,
            }}
          />
        </div>
      </div>

      {/* Senescence warning */}
      {isSenescent && (
        <div style={genStyles.senescenceWarning}>
          <span style={genStyles.warningGlyph}>{'\u26A0'}</span>
          <span style={genStyles.warningText}>SENESCENCIA</span>
        </div>
      )}

      {/* Metrics summary — compact */}
      <div style={genStyles.metricsRow}>
        <MetricChip label="INE" value={status.metrics.inertia} warn={status.metrics.inertia >= 0.8} />
        <MetricChip label="COH" value={status.metrics.coherence} warn={status.metrics.coherence <= 0.2} />
        <MetricChip label="SAT" value={status.metrics.resonance_saturation} warn={status.metrics.resonance_saturation >= 0.8} />
      </div>

      <div style={genStyles.separator} />
    </div>
  );
}

// ── Metric Chip ─────────────────────────────────────────────────

interface MetricChipProps {
  label: string;
  value: number;
  warn: boolean;
}

function MetricChip({ label, value, warn }: MetricChipProps) {
  return (
    <div style={genStyles.chip}>
      <span style={genStyles.chipLabel}>{label}</span>
      <span style={{
        ...genStyles.chipValue,
        color: warn ? '#f59e0b' : 'var(--aria-text-ghost)',
      }}>
        {(value * 100).toFixed(0)}
      </span>
    </div>
  );
}

// ── Death Notification Banner ───────────────────────────────────

interface DeathNotificationBannerProps {
  notification: DeathNotification;
}

function DeathNotificationBanner({ notification }: DeathNotificationBannerProps) {
  const cause = notification.event.cause;
  const causeLabel = DEATH_CAUSE_LABELS[cause] ?? cause.toUpperCase();
  const causeGlyph = DEATH_CAUSE_GLYPHS[cause] ?? '\u2620';

  return (
    <div style={deathStyles.banner}>
      <div style={deathStyles.glyphLine}>
        <span style={deathStyles.glyph}>{causeGlyph}</span>
      </div>
      <div style={deathStyles.causeLabel}>{causeLabel}</div>
      <div style={deathStyles.message}>
        Generación {notification.event.biological_age >= 0
          ? `finalizada — edad biológica ${formatBioAge(notification.event.biological_age)}`
          : 'finalizada'}
      </div>
      <div style={deathStyles.rebirthLine}>
        {'\u2B06'} GEN {notification.new_generation_number} nacida
      </div>
    </div>
  );
}

// ── Genealogy Section (collapsible) ─────────────────────────────

interface GenealogySectionProps {
  genealogy: GenealogyTree;
}

function GenealogySection({ genealogy }: GenealogySectionProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div style={treeStyles.container}>
      <button
        onClick={() => setExpanded(!expanded)}
        style={treeStyles.toggle}
      >
        <span style={treeStyles.toggleGlyph}>
          {expanded ? '\u25BE' : '\u25B8'}
        </span>
        <span style={treeStyles.toggleLabel}>
          LINAJE ({genealogy.generations.length} gen)
        </span>
      </button>

      {expanded && (
        <div style={treeStyles.list}>
          {genealogy.generations.map((gen, idx) => (
            <GenealogyRow
              key={gen.id as string}
              gen={gen}
              isCurrent={gen.id === genealogy.current_id}
              isLast={idx === genealogy.generations.length - 1}
            />
          ))}
        </div>
      )}

      <div style={genStyles.separator} />
    </div>
  );
}

interface GenealogyRowProps {
  gen: GenerationSummary;
  isCurrent: boolean;
  isLast: boolean;
}

function GenealogyRow({ gen, isCurrent, isLast }: GenealogyRowProps) {
  const causeGlyph = gen.cause_of_death
    ? DEATH_CAUSE_GLYPHS[gen.cause_of_death] ?? '\u2620'
    : null;
  const causeLabel = gen.cause_of_death
    ? DEATH_CAUSE_LABELS[gen.cause_of_death] ?? gen.cause_of_death
    : null;
  const name = getGenerationName(gen.number);

  return (
    <div style={treeStyles.rowWrapper}>
      {/* Tree connector */}
      <div style={treeStyles.connectorCol}>
        <div style={{
          ...treeStyles.connectorDot,
          background: isCurrent ? '#6366f1' : 'var(--aria-text-ghost)',
          boxShadow: isCurrent ? '0 0 4px #6366f180' : 'none',
        }} />
        {!isLast && <div style={treeStyles.connectorLine} />}
      </div>

      {/* Row content */}
      <div style={{
        ...treeStyles.row,
        borderLeftColor: isCurrent ? '#6366f1' : 'transparent',
        background: isCurrent ? '#6366f108' : 'transparent',
      }}>
        {/* Header: name + status */}
        <div style={treeStyles.rowHeader}>
          <span style={{
            ...treeStyles.genNum,
            color: isCurrent ? '#6366f1' : 'var(--aria-text-label)',
          }}>
            {name}
          </span>
          {isCurrent && (
            <span style={treeStyles.aliveTag}>VIVA</span>
          )}
          {causeGlyph && (
            <span style={treeStyles.deathGlyph}>{causeGlyph}</span>
          )}
        </div>

        {/* Dates: birth → death or "ahora" */}
        <div style={treeStyles.rowDates}>
          <span style={treeStyles.dateText}>
            {formatBirthDate(gen.born_at)}
          </span>
          {gen.died_at != null && (
            <>
              <span style={treeStyles.dateArrow}>{'\u2192'}</span>
              <span style={treeStyles.dateText}>
                {formatBirthDate(gen.died_at)}
              </span>
            </>
          )}
        </div>

        {/* Details: lifespan, cause, traits */}
        <div style={treeStyles.rowDetail}>
          <span style={treeStyles.lifespan}>
            {'\u23F1'} {formatLifespan(gen.born_at, gen.died_at)}
          </span>
          {gen.biological_age_at_death != null && (
            <span style={treeStyles.deathAge}>
              bio {formatBioAge(gen.biological_age_at_death)}
            </span>
          )}
        </div>

        {/* Cause of death */}
        {causeLabel && (
          <div style={treeStyles.causeRow}>
            <span style={treeStyles.causeText}>
              {causeGlyph} {causeLabel}
            </span>
          </div>
        )}

        {/* Inherited traits */}
        {gen.trait_count > 0 && (
          <div style={treeStyles.traitRow}>
            <span style={treeStyles.traitCount}>
              {'\u2B06'} {gen.trait_count} rasgo{gen.trait_count !== 1 ? 's' : ''} heredado{gen.trait_count !== 1 ? 's' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ── CycleEntryRow (unchanged from original) ─────────────────────

interface CycleEntryRowProps {
  entry: CycleEntry;
  isFirst: boolean;
}

function CycleEntryRow({ entry, isFirst }: CycleEntryRowProps) {
  const lines = interpretCycle(entry);
  const ts = new Date(entry.timestamp);
  const timeStr = ts.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div
      style={{
        ...styles.entry,
        animation: isFirst ? 'fadein 0.4s ease' : undefined,
      }}
    >
      {/* Cycle number label */}
      <div style={styles.cycleLabel}>── ciclo #{entry.cycle_number} ──</div>

      {/* Timestamp */}
      <div style={styles.timestamp}>{timeStr}</div>

      {/* Compass change */}
      {entry.compass && Math.abs(entry.compass.angle_shift) >= 1 && (
        <div style={styles.compassLine}>
          <span style={styles.compassGlyph}>{entry.compass.angle_shift > 0 ? '↻' : '↺'}</span>
          <span style={styles.compassText}>
            {entry.compass.new_direction ?? 'desplazamiento'}
          </span>
        </div>
      )}

      {/* Pillar deltas */}
      {entry.pillar_deltas.map((pd, i) => (
        <div key={i} style={styles.pillarLine}>
          <span style={styles.pillarName}>{pd.pillar.toUpperCase()}</span>
          <span
            style={{
              ...styles.pillarDelta,
              color: pd.delta >= 0 ? '#6366f1' : '#64748b',
            }}
          >
            {formatDelta(pd.delta)}
          </span>
          {pd.reason ? (
            <span style={styles.pillarReason}>{pd.reason}</span>
          ) : null}
        </div>
      ))}

      {/* Narrative lines (from interpretCycle — shown if no pillar_deltas) */}
      {entry.pillar_deltas.length === 0 && lines.map((line, i) => (
        <div key={i} style={styles.narrativeLine}>{line}</div>
      ))}

      {/* Environment */}
      {entry.environment && (
        <div style={styles.envLine}>
          {entry.environment.weather} · {entry.environment.terrain}
        </div>
      )}

      {/* Separator */}
      <div style={styles.separator} />
    </div>
  );
}

// ── Styles: Generation Header ───────────────────────────────────

const genStyles: Record<string, CSSProperties> = {
  container: {
    padding: '8px 12px 0',
    flexShrink: 0,
  },
  nameRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '4px',
  },
  genName: {
    fontSize: '11px',
    fontWeight: 'bold',
    color: '#c4b5fd',
    letterSpacing: '0.1em',
    fontFamily: 'var(--aria-font-mono)',
  },
  genBadge: {
    fontSize: '7px',
    color: '#6366f1',
    letterSpacing: '0.2em',
    fontWeight: 'bold',
    fontFamily: 'var(--aria-font-mono)',
    padding: '1px 4px',
    border: '1px solid #6366f130',
    borderRadius: '2px',
  },
  birthRow: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '4px',
    marginBottom: '2px',
  },
  birthLabel: {
    fontSize: '6px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.15em',
  },
  birthValue: {
    fontSize: '8px',
    color: 'var(--aria-text-ghost)',
    fontFamily: 'var(--aria-font-mono)',
  },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: '6px',
  },
  ageTagLabel: {
    fontSize: '6px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.15em',
  },
  ageLabel: {
    fontSize: '9px',
    color: 'var(--aria-text-ghost)',
    fontFamily: 'var(--aria-font-mono)',
  },
  barContainer: {
    marginBottom: '6px',
  },
  barLabel: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '7px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.15em',
    marginBottom: '3px',
  },
  barTrack: {
    position: 'relative' as const,
    height: '4px',
    background: 'var(--aria-border)',
    borderRadius: '2px',
    overflow: 'visible' as const,
  },
  barFill: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    height: '100%',
    borderRadius: '2px',
    transition: 'width 0.6s ease, background 0.6s ease',
  },
  thresholdMarker: {
    position: 'absolute' as const,
    top: '-1px',
    width: '1px',
    height: '6px',
    background: '#f59e0b40',
  },
  senescenceWarning: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    marginBottom: '4px',
  },
  warningGlyph: {
    fontSize: '9px',
    color: '#f59e0b',
  },
  warningText: {
    fontSize: '7px',
    color: '#f59e0b',
    letterSpacing: '0.2em',
    fontWeight: 'bold',
  },
  metricsRow: {
    display: 'flex',
    gap: '6px',
    marginTop: '4px',
    marginBottom: '6px',
  },
  chip: {
    display: 'flex',
    gap: '2px',
    alignItems: 'baseline',
  },
  chipLabel: {
    fontSize: '7px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.1em',
  },
  chipValue: {
    fontSize: '8px',
    fontFamily: 'var(--aria-font-mono)',
  },
  separator: {
    height: '1px',
    background: 'var(--aria-border)',
  },
};

// ── Styles: Death Notification ──────────────────────────────────

const deathStyles: Record<string, CSSProperties> = {
  banner: {
    padding: '10px 12px',
    background: 'linear-gradient(180deg, #1a0a2e, #0a0f1e)',
    borderBottom: '1px solid #ef444440',
    animation: 'fadein 0.6s ease',
    textAlign: 'center' as const,
    flexShrink: 0,
  },
  glyphLine: {
    marginBottom: '4px',
  },
  glyph: {
    fontSize: '16px',
    color: '#ef4444',
  },
  causeLabel: {
    fontSize: '8px',
    color: '#ef4444',
    letterSpacing: '0.3em',
    fontWeight: 'bold',
    marginBottom: '4px',
  },
  message: {
    fontSize: '8px',
    color: 'var(--aria-text-muted)',
    letterSpacing: '0.05em',
    marginBottom: '6px',
  },
  rebirthLine: {
    fontSize: '9px',
    color: '#6366f1',
    letterSpacing: '0.15em',
    fontFamily: 'var(--aria-font-mono)',
  },
};

// ── Styles: Genealogy Tree ──────────────────────────────────────

const treeStyles: Record<string, CSSProperties> = {
  container: {
    flexShrink: 0,
  },
  toggle: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    width: '100%',
    padding: '6px 12px',
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    color: 'var(--aria-text-label)',
  },
  toggleGlyph: {
    fontSize: '8px',
    color: 'var(--aria-text-ghost)',
  },
  toggleLabel: {
    fontSize: '7px',
    letterSpacing: '0.2em',
    color: 'var(--aria-text-label)',
  },
  list: {
    padding: '0 12px 6px',
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '0px',
  },
  rowWrapper: {
    display: 'flex',
    gap: '0px',
  },
  connectorCol: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    width: '12px',
    flexShrink: 0,
    paddingTop: '6px',
  },
  connectorDot: {
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    flexShrink: 0,
  },
  connectorLine: {
    width: '1px',
    flex: 1,
    background: 'var(--aria-border)',
    minHeight: '8px',
  },
  row: {
    flex: 1,
    paddingLeft: '6px',
    paddingBottom: '6px',
    borderLeft: '2px solid',
    borderLeftColor: 'transparent',
  },
  rowHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
  },
  genNum: {
    fontSize: '8px',
    fontFamily: 'var(--aria-font-mono)',
    fontWeight: 'bold',
  },
  aliveTag: {
    fontSize: '6px',
    color: '#22c55e',
    letterSpacing: '0.15em',
    fontWeight: 'bold',
  },
  deathGlyph: {
    fontSize: '8px',
    color: 'var(--aria-text-ghost)',
  },
  rowDates: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '3px',
    marginTop: '1px',
  },
  dateText: {
    fontSize: '7px',
    color: 'var(--aria-text-faint)',
    fontFamily: 'var(--aria-font-mono)',
  },
  dateArrow: {
    fontSize: '7px',
    color: 'var(--aria-text-ghost)',
  },
  rowDetail: {
    display: 'flex',
    gap: '6px',
    alignItems: 'baseline',
    marginTop: '2px',
  },
  lifespan: {
    fontSize: '7px',
    color: 'var(--aria-text-ghost)',
    fontFamily: 'var(--aria-font-mono)',
  },
  deathAge: {
    fontSize: '7px',
    color: 'var(--aria-text-faint)',
    fontFamily: 'var(--aria-font-mono)',
  },
  causeRow: {
    marginTop: '1px',
  },
  causeText: {
    fontSize: '7px',
    color: '#ef444490',
    letterSpacing: '0.05em',
  },
  traitRow: {
    marginTop: '1px',
  },
  traitCount: {
    fontSize: '7px',
    color: '#6366f190',
    letterSpacing: '0.05em',
  },
};

// ── Styles: Base (preserved from original) ──────────────────────

const styles: Record<string, CSSProperties> = {
  container: {
    width: '260px',
    minWidth: '260px',
    maxWidth: '260px',
    height: '100%',
    flexShrink: 0,
    flexGrow: 0,
    borderRight: '1px solid var(--aria-border)',
    background: 'var(--aria-bg-deep)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  headerBar: {
    padding: '6px 12px',
    borderBottom: '1px solid #0a0f1e',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'var(--aria-bg-deep)',
    flexShrink: 0,
  },
  headerLine: {
    flex: 1,
    height: '1px',
    background: 'linear-gradient(90deg, transparent, var(--aria-border-subtle))',
  },
  headerLabel: {
    fontSize: '8px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.3em',
    whiteSpace: 'nowrap' as const,
  },
  scrollArea: {
    flex: 1,
    overflowY: 'auto' as const,
    overflowX: 'hidden' as const,
    minHeight: 0,
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: '60px',
    gap: '10px',
  },
  emptyGlyph: {
    fontSize: '28px',
    color: 'var(--aria-border)',
  },
  emptyText: {
    fontSize: '9px',
    color: 'var(--aria-text-ghost)',
    letterSpacing: '0.2em',
  },
  entry: {
    padding: '10px 12px 0',
  },
  cycleLabel: {
    fontSize: '9px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.2em',
    marginBottom: '3px',
  },
  timestamp: {
    fontSize: '8px',
    color: 'var(--aria-text-faint)',
    marginBottom: '6px',
    fontFamily: 'var(--aria-font-mono)',
  },
  compassLine: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    marginBottom: '4px',
  },
  compassGlyph: {
    fontSize: '10px',
    color: 'var(--aria-violet-muted)',
  },
  compassText: {
    fontSize: '9px',
    color: 'var(--aria-violet-muted)',
    letterSpacing: '0.05em',
  },
  pillarLine: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '4px',
    marginBottom: '3px',
    flexWrap: 'wrap' as const,
  },
  pillarName: {
    fontSize: '8px',
    color: 'var(--aria-text-label)',
    letterSpacing: '0.15em',
    flexShrink: 0,
  },
  pillarDelta: {
    fontSize: '9px',
    fontFamily: 'var(--aria-font-mono)',
    flexShrink: 0,
  },
  pillarReason: {
    fontSize: '8px',
    color: 'var(--aria-text-muted)',
    letterSpacing: '0.03em',
    fontStyle: 'italic' as const,
    lineHeight: '1.3',
  },
  narrativeLine: {
    fontSize: '9px',
    color: 'var(--aria-text-muted)',
    letterSpacing: '0.03em',
    marginBottom: '3px',
    lineHeight: '1.4',
  },
  envLine: {
    fontSize: '8px',
    color: 'var(--aria-text-ghost)',
    letterSpacing: '0.05em',
    marginTop: '4px',
    fontStyle: 'italic' as const,
  },
  separator: {
    height: '1px',
    background: 'var(--aria-border)',
    marginTop: '10px',
  },
};
