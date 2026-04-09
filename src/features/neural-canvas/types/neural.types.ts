/**
 * ARIA — Neural Canvas types
 *
 * Strict TypeScript definitions for the NeuralCanvas feature.
 * Covers props, region definitions, particle runtime, and API response.
 */

import type { SedimentLayer } from '@/features/sediment/types/sediment.types';

// ── Component props ───────────────────────────────────────────────

export interface NeuralCanvasProps {
  /** 0-1, maps to compass.coherence */
  consciousnessScore: number;
  sedimentLayers: SedimentLayer;
  /** 0-1, maps to compass.magnitude */
  compassValue: number;
  generation: number;
  /** 0-1 */
  worldActivity: number;
  isProcessing: boolean;
  /** 0-1, used for the status badge */
  biologicalAge?: number;
  /** 0-1 vitality score; null when no vitality data yet */
  vitality?: number;
}

// ── Region identifiers ────────────────────────────────────────────

export type RegionId =
  | 'meta_control'
  | 'working_memory'
  | 'association'
  | 'brainstem'
  | 'cerebellum'
  | 'sensory_cortex';

// ── Region definition (static config) ────────────────────────────

export interface RegionDef {
  id: RegionId;
  label: string;
  /** Hex color, e.g. '#c084fc' */
  color: string;
  /** RGBA string for glow effect */
  glowColor: string;
  /** Center x, normalized 0-1 relative to canvas width */
  cx: number;
  /** Center y, normalized 0-1 relative to canvas height */
  cy: number;
  /** Ellipse x-radius, normalized 0-1 relative to canvas width */
  rx: number;
  /** Ellipse y-radius, normalized 0-1 relative to canvas height */
  ry: number;
  /** Minimum particle count at zero activity */
  baseCount: number;
  /** Maximum particle count at full activity */
  maxCount: number;
  /**
   * Pseudo-3D depth: positive = closer to viewer, negative = further back.
   * Range roughly -0.20 (deepest) to +0.20 (closest).
   * Optional — defaults to 0 (neutral depth) when omitted.
   */
  z?: number;
}

// ── Neural signal spark (travels between regions) ─────────────────

export interface Spark {
  /** Journey completion — 0 (at source) → 1 (at destination) */
  progress: number;
  /** Progress increment per frame */
  speed: number;
  /** Index into REGION_DEFS for the source region */
  fromIdx: number;
  /** Index into REGION_DEFS for the destination region */
  toIdx: number;
  /** Hex color inherited from source region */
  color: string;
  /** Base alpha (0.6–1.0) */
  alpha: number;
}

// ── Particle ──────────────────────────────────────────────────────

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radius in px */
  r: number;
  opacity: number;
  /** Frames remaining in pulse (0 = not pulsing) */
  pulseTimer: number;
  /** 0-1 */
  pulseIntensity: number;
}

// ── Region runtime (mutable per frame) ───────────────────────────

export interface RegionRuntime {
  def: RegionDef;
  particles: Particle[];
  /** 0-1 current activity level */
  activityLevel: number;
  /** Frames until next random pulse trigger */
  nextPulseIn: number;
}

// ── API response ──────────────────────────────────────────────────

export interface NeuralStateResponse {
  consciousnessScore: number;
  sedimentLayers: SedimentLayer;
  compassValue: number;
  generation: number;
  worldActivity: number;
  isProcessing: boolean;
  biologicalAge: number;
  vitality: number | null;
}
