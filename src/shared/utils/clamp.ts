/**
 * ARIA — Math utilities for clamping and interpolation
 */

/** Clamps value to [min, max] range */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Clamps value to [0, 1] — useful for intensities, strengths, etc. */
export function normalizeToUnit(value: number): number {
  return clamp(value, 0, 1);
}

/** Clamps value to [-1, 1] — useful for valence, sentiment, etc. */
export function normalizeToSigned(value: number): number {
  return clamp(value, -1, 1);
}

/** Linear interpolation between a and b by factor t (clamped to [0, 1]) */
export function lerp(a: number, b: number, t: number): number {
  const ct = clamp(t, 0, 1);
  return a + (b - a) * ct;
}
