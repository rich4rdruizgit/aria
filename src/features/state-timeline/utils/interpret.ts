import type { CycleEntry } from '../types/timeline.types';

export function formatDelta(delta: number): string {
  const pct = Math.round(delta * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

export function interpretCycle(entry: CycleEntry): string[] {
  const lines: string[] = [];

  // Compass interpretation
  if (entry.compass) {
    const { angle_shift, magnitude_delta, new_direction, new_pull } = entry.compass;

    if (Math.abs(angle_shift) >= 1) {
      const dir = angle_shift > 0 ? 'derecha' : 'izquierda';
      const label = new_direction ? ` → ${new_direction}` : '';
      lines.push(`orientación giró ${Math.abs(Math.round(angle_shift))}° hacia ${dir}${label}`);
    }

    if (Math.abs(magnitude_delta) >= 0.01) {
      const action = magnitude_delta > 0 ? 'aumentó' : 'disminuyó';
      lines.push(`magnitud ${action} ${formatDelta(magnitude_delta)}`);
    }

    if (new_pull && Math.abs(angle_shift) < 1 && Math.abs(magnitude_delta) < 0.01) {
      lines.push(`atracción: ${new_pull}`);
    }
  }

  // Pillar interpretations — use reason directly
  for (const pd of entry.pillar_deltas) {
    if (pd.reason) {
      lines.push(pd.reason);
    }
  }

  if (lines.length === 0 && entry.signal_count > 0) {
    lines.push(`${entry.signal_count} señal${entry.signal_count > 1 ? 'es' : ''} procesada${entry.signal_count > 1 ? 's' : ''}`);
  }

  return lines.slice(0, 3);
}
