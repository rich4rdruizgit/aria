/**
 * ARIA — NeuralCanvas component v3
 *
 * Canvas 2D visualization of ARIA's neural activity. Six brain regions
 * rendered as particle systems, connected by synaptic lines.
 * Runs a 60fps RAF loop; all animation state lives in refs — zero React
 * re-renders during the animation loop.
 *
 * v2 improvements:
 *   - Ellipse radii normalized to min(cw,ch) — no more pancakes
 *   - All regions always visible (outline + ghost particles when dormant)
 *   - Cross-region connections use gradient lines + isProcessing boost
 *   - Region labels always visible (min opacity 0.15)
 *   - Synapses = max(12, marks + grooves) — never zero
 *
 * v3 improvements:
 *   - Pseudo-3D depth cues: z-value per region scales size + opacity
 *   - Neural signal sparks: glowing dots travel along cross-connections
 *   - Brain silhouette: subtle two-lobe outline drawn as background
 *
 * Regions:
 *   Meta Control    — top center   — consciousness / coherence
 *   Working Memory  — left         — sediment marks + grooves
 *   Association     — right        — groove strength
 *   Cerebellum      — center       — compass value
 *   Brainstem       — bottom left  — habit automaticity
 *   Sensory Cortex  — bottom right — world activity
 */

import React, { useRef, useEffect, useCallback } from 'react';
import type {
  NeuralCanvasProps,
  RegionDef,
  RegionRuntime,
  Particle,
  Spark,
} from '../types/neural.types';

// ── Region definitions (static config) ────────────────────────────
// rx/ry are fractions of Math.min(cw, ch) — aspect-ratio independent
// z: positive = closer to viewer (+0.20 max), negative = further back (−0.20 min)

const REGION_DEFS: RegionDef[] = [
  {
    id: 'meta_control',
    label: 'Meta Control',
    color: '#c084fc',
    glowColor: 'rgba(192,132,252,0.25)',
    cx: 0.50, cy: 0.16,
    rx: 0.22, ry: 0.13,
    baseCount: 12, maxCount: 45,
    z: 0.20,
  },
  {
    id: 'working_memory',
    label: 'Working Memory',
    color: '#60a5fa',
    glowColor: 'rgba(96,165,250,0.25)',
    cx: 0.22, cy: 0.42,
    rx: 0.17, ry: 0.13,
    baseCount: 10, maxCount: 40,
    z: 0.10,
  },
  {
    id: 'association',
    label: 'Association',
    color: '#34d399',
    glowColor: 'rgba(52,211,153,0.25)',
    cx: 0.78, cy: 0.42,
    rx: 0.17, ry: 0.13,
    baseCount: 10, maxCount: 40,
    z: 0.10,
  },
  {
    id: 'cerebellum',
    label: 'Cerebellum',
    color: '#fbbf24',
    glowColor: 'rgba(251,191,36,0.25)',
    cx: 0.50, cy: 0.60,
    rx: 0.18, ry: 0.12,
    baseCount: 8, maxCount: 35,
    z: -0.05,
  },
  {
    id: 'brainstem',
    label: 'Brainstem',
    color: '#f87171',
    glowColor: 'rgba(248,113,113,0.25)',
    cx: 0.26, cy: 0.80,
    rx: 0.15, ry: 0.11,
    baseCount: 8, maxCount: 30,
    z: -0.20,
  },
  {
    id: 'sensory_cortex',
    label: 'Sensory Cortex',
    color: '#fb923c',
    glowColor: 'rgba(251,146,60,0.25)',
    cx: 0.74, cy: 0.80,
    rx: 0.15, ry: 0.11,
    baseCount: 8, maxCount: 30,
    z: 0.05,
  },
];

// ── Cross-region connection pairs ─────────────────────────────────

const CROSS_CONNECTIONS: [number, number][] = [
  [0, 1], // Meta Control   ↔ Working Memory
  [0, 2], // Meta Control   ↔ Association
  [0, 3], // Meta Control   ↔ Cerebellum
  [1, 3], // Working Memory ↔ Cerebellum
  [2, 3], // Association    ↔ Cerebellum
  [3, 4], // Cerebellum     ↔ Brainstem
  [3, 5], // Cerebellum     ↔ Sensory Cortex
  [1, 4], // Working Memory ↔ Brainstem
  [2, 5], // Association    ↔ Sensory Cortex
];

// ── Badge thresholds ──────────────────────────────────────────────

const JUVENILE_MAX  = 0.4;
const SENESCENT_MIN = 0.85;

// ── Helpers ───────────────────────────────────────────────────────

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function randRange(lo: number, hi: number): number {
  return lo + Math.random() * (hi - lo);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Depth scale factor for pseudo-3D effect.
 * z=0 → scale 1.0 (neutral), z=+0.20 → 1.056 (closer/bigger),
 * z=−0.20 → 0.944 (farther/smaller).
 */
function depthScale(z: number): number {
  return 1 + z * 0.28;
}

/**
 * Compute pixel ellipse radii from normalized region def.
 * Uses minDim so regions look the same regardless of canvas aspect ratio.
 * Applies pseudo-3D depth scaling when the region has a z value.
 */
function ellipseRadii(def: RegionDef, minDim: number): { eRx: number; eRy: number } {
  const ds = depthScale(def.z ?? 0);
  return {
    eRx: def.rx * minDim * ds,
    eRy: def.ry * minDim * 0.70 * ds, // slight horizontal flatten for organic feel
  };
}

/** Create a fresh particle inside the region ellipse */
function spawnParticle(
  def: RegionDef,
  cw: number,
  ch: number,
  minDim: number,
  dormant = false,
): Particle {
  const { eRx, eRy } = ellipseRadii(def, minDim);
  const angle = Math.random() * Math.PI * 2;
  const t = Math.sqrt(Math.random());
  const x = def.cx * cw + Math.cos(angle) * eRx * t * 0.8;
  const y = def.cy * ch + Math.sin(angle) * eRy * t * 0.8;
  const ds = depthScale(def.z ?? 0);

  return {
    x,
    y,
    vx: randRange(-0.3, 0.3),
    vy: randRange(-0.3, 0.3),
    r: (dormant ? randRange(0.8, 1.4) : randRange(1.2, 2.4)) * ds,
    opacity: dormant ? randRange(0.08, 0.18) : randRange(0.4, 0.85),
    pulseTimer: 0,
    pulseIntensity: 0,
  };
}

function buildParticles(
  def: RegionDef,
  count: number,
  cw: number,
  ch: number,
  minDim: number,
): Particle[] {
  return Array.from({ length: count }, () => spawnParticle(def, cw, ch, minDim));
}

// ── Activity calculator ────────────────────────────────────────────

function computeActivity(regionId: RegionDef['id'], props: NeuralCanvasProps): number {
  const { sedimentLayers, consciousnessScore, compassValue, worldActivity, isProcessing } = props;
  const { marks, grooves, habits, dispositions } = sedimentLayers;

  let activity = 0;

  switch (regionId) {
    case 'meta_control':
      activity = consciousnessScore;
      break;

    case 'working_memory':
      activity = clamp((marks.length + grooves.length) / 20, 0, 1);
      break;

    case 'association':
      activity = grooves.length > 0
        ? clamp(grooves.reduce((sum, g) => sum + g.strength, 0) / grooves.length, 0, 1)
        : 0;
      break;

    case 'brainstem':
      activity = habits.length > 0
        ? clamp(
            habits.reduce((sum, h) => sum + (h as { automaticity: number }).automaticity, 0) / habits.length,
            0,
            1,
          )
        : clamp(dispositions.length / 10, 0, 1);
      break;

    case 'cerebellum':
      activity = compassValue;
      break;

    case 'sensory_cortex':
      activity = worldActivity;
      break;

    default:
      activity = 0;
  }

  return isProcessing ? clamp(activity + 0.3, 0, 1) : activity;
}

// ── Component ─────────────────────────────────────────────────────

export function NeuralCanvas(props: NeuralCanvasProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Props ref so the RAF loop always reads latest without re-registering
  const propsRef = useRef<NeuralCanvasProps>(props);
  useEffect(() => { propsRef.current = props; });

  // All animation state in refs — never React state
  const regionsRef  = useRef<RegionRuntime[]>([]);
  const sparksRef   = useRef<Spark[]>([]);
  const rafRef      = useRef<number>(0);
  const dimsRef     = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  // ── Initialise / resize regions ───────────────────────────────

  const initRegions = useCallback((cw: number, ch: number) => {
    const minDim = Math.min(cw, ch);
    const currentProps = propsRef.current;

    regionsRef.current = REGION_DEFS.map((def) => {
      const activity = computeActivity(def.id, currentProps);
      const count = def.baseCount + Math.floor(activity * (def.maxCount - def.baseCount));
      return {
        def,
        particles: buildParticles(def, count, cw, ch, minDim),
        activityLevel: activity,
        nextPulseIn: Math.floor(randRange(30, 120)),
      };
    });

    // Clear sparks on resize
    sparksRef.current = [];
  }, []);

  // ── RAF loop ──────────────────────────────────────────────────

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w: cw, h: ch } = dimsRef.current;
    const p = propsRef.current;
    const minDim = Math.min(cw, ch);

    // ── 1. Update activity + particle count ───────────────────

    for (let regionIdx = 0; regionIdx < regionsRef.current.length; regionIdx++) {
      const region = regionsRef.current[regionIdx];
      if (!region) continue;

      const newActivity = computeActivity(region.def.id, p);
      region.activityLevel = newActivity;

      const targetCount = region.def.baseCount + Math.floor(newActivity * (region.def.maxCount - region.def.baseCount));
      const delta = targetCount - region.particles.length;

      if (delta > 0) {
        for (let i = 0; i < delta; i++) {
          region.particles.push(spawnParticle(region.def, cw, ch, minDim));
        }
      } else if (delta < 0) {
        region.particles.splice(targetCount);
      }

      // ── 2. Maybe trigger random pulse ────────────────────

      region.nextPulseIn--;
      if (region.nextPulseIn <= 0) {
        if (Math.random() < newActivity * 0.6 + 0.1) {
          const pulseCount = Math.max(1, Math.floor(region.particles.length * 0.3));
          for (let i = 0; i < pulseCount; i++) {
            const idx = Math.floor(Math.random() * region.particles.length);
            const particle = region.particles[idx];
            if (particle) {
              particle.pulseTimer     = 30;
              particle.pulseIntensity = randRange(0.6, 1.0);
            }
          }
        }
        region.nextPulseIn = Math.floor(randRange(20, 100) / (newActivity + 0.1));

        // ── 2a. Maybe spawn a spark ────────────────────────
        if (Math.random() < 0.5) {
          // Find connections that include this region
          const eligible = CROSS_CONNECTIONS.filter(
            ([ia, ib]) => ia === regionIdx || ib === regionIdx,
          );
          if (eligible.length > 0) {
            const pair = eligible[Math.floor(Math.random() * eligible.length)];
            if (pair) {
              const [fromIdx, toIdx] = pair[0] === regionIdx
                ? [pair[0], pair[1]]
                : [pair[1], pair[0]];
              sparksRef.current.push({
                progress: 0,
                speed: randRange(0.008, 0.018),
                fromIdx,
                toIdx,
                color: region.def.color,
                alpha: randRange(0.6, 1.0),
              });
            }
          }
        }
      }

      // ── 3. Update particles (brownian + soft boundary) ───

      const maxSpeed = p.isProcessing ? 2.5 : 1.5;
      const { eRx, eRy } = ellipseRadii(region.def, minDim);
      const eCx = region.def.cx * cw;
      const eCy = region.def.cy * ch;

      for (const particle of region.particles) {
        // Brownian motion
        particle.vx += (Math.random() - 0.5) * 0.3;
        particle.vy += (Math.random() - 0.5) * 0.3;

        // Damping
        particle.vx *= 0.97;
        particle.vy *= 0.97;

        // Speed cap
        const speed = Math.sqrt(particle.vx * particle.vx + particle.vy * particle.vy);
        if (speed > maxSpeed) {
          particle.vx = (particle.vx / speed) * maxSpeed;
          particle.vy = (particle.vy / speed) * maxSpeed;
        }

        // Soft ellipse boundary
        const dx   = particle.x - eCx;
        const dy   = particle.y - eCy;
        const norm = (dx * dx) / (eRx * eRx) + (dy * dy) / (eRy * eRy);
        if (norm > 0.85) {
          const excess = (norm - 0.85) * 3;
          particle.vx -= (dx / (eRx * eRx)) * excess * 2;
          particle.vy -= (dy / (eRy * eRy)) * excess * 2;
        }

        particle.x += particle.vx;
        particle.y += particle.vy;

        // Pulse fade
        if (particle.pulseTimer > 0) {
          particle.pulseTimer--;
          if (particle.pulseTimer === 0) particle.pulseIntensity = 0;
        }
      }
    }

    // ── 3b. Update sparks ─────────────────────────────────────

    for (const spark of sparksRef.current) {
      spark.progress += spark.speed;
    }
    sparksRef.current = sparksRef.current.filter((spark) => spark.progress < 1);

    // ── 4. Clear + background ────────────────────────────────

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, cw, ch);

    // ── 4a. Brain silhouette (two overlapping lobes) ─────────

    ctx.save();
    ctx.strokeStyle = 'rgba(120,120,180,0.05)';
    ctx.lineWidth = 1.5;

    // Left hemisphere lobe
    ctx.beginPath();
    ctx.ellipse(cw * 0.38, ch * 0.48, minDim * 0.28, minDim * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Right hemisphere lobe
    ctx.beginPath();
    ctx.ellipse(cw * 0.62, ch * 0.48, minDim * 0.28, minDim * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Subtle radial ambient glow per active region
    for (const region of regionsRef.current) {
      const { def, activityLevel } = region;
      if (activityLevel < 0.05) continue;
      const ds = depthScale(def.z ?? 0);
      const { eRx } = ellipseRadii(def, minDim);
      const grad = ctx.createRadialGradient(
        def.cx * cw, def.cy * ch, 0,
        def.cx * cw, def.cy * ch, eRx * 1.8 * ds,
      );
      const [r, g, b] = hexToRgb(def.color);
      grad.addColorStop(0, `rgba(${r},${g},${b},${activityLevel * 0.07})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, cw, ch);
    }

    // ── Draw regions back-to-front (sort by z ascending) ─────
    // Lower z = farther back = drawn first so closer regions appear on top.

    const sortedRegions = [...regionsRef.current].sort(
      (a, b) => (a.def.z ?? 0) - (b.def.z ?? 0),
    );

    // ── 5a. Region outlines (always visible, even when dormant) ──

    for (const region of sortedRegions) {
      const { def, activityLevel } = region;
      const { eRx, eRy } = ellipseRadii(def, minDim);
      const ds = depthScale(def.z ?? 0);
      const [r, g, b] = hexToRgb(def.color);
      // Minimum alpha 0.15 — depth affects SIZE only, not visibility
      const outlineAlpha = Math.max(0.15, activityLevel * 0.35);
      ctx.beginPath();
      ctx.ellipse(def.cx * cw, def.cy * ch, eRx, eRy, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${r},${g},${b},${outlineAlpha})`;
      ctx.lineWidth = 1.0 * Math.max(0.6, ds);
      ctx.stroke();
    }

    // ── 5b. Cross-region connections (gradient lines) ────────────

    for (const [ia, ib] of CROSS_CONNECTIONS) {
      const regionA = regionsRef.current[ia];
      const regionB = regionsRef.current[ib];
      if (!regionA || !regionB) continue;

      const actMin = Math.min(regionA.activityLevel, regionB.activityLevel);
      // Always try to draw if either region has any activity (threshold 0.01)
      if (actMin < 0.01) continue;

      const maxDist  = minDim * 0.65;
      // Boost alpha when processing
      const alphaBase = p.isProcessing ? actMin * 0.30 : actMin * 0.14;
      const [rA, gA, bA] = hexToRgb(regionA.def.color);
      const [rB, gB, bB] = hexToRgb(regionB.def.color);

      for (let ai = 0; ai < regionA.particles.length; ai += 3) {
        const pa = regionA.particles[ai];
        if (!pa) continue;
        for (let bi = 0; bi < regionB.particles.length; bi += 3) {
          const pb = regionB.particles[bi];
          if (!pb) continue;
          const dx = pa.x - pb.x;
          const dy = pa.y - pb.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * alphaBase;
            // Gradient from regionA color to regionB color
            const grad = ctx.createLinearGradient(pa.x, pa.y, pb.x, pb.y);
            grad.addColorStop(0, `rgba(${rA},${gA},${bA},${alpha})`);
            grad.addColorStop(1, `rgba(${rB},${gB},${bB},${alpha})`);
            ctx.beginPath();
            ctx.strokeStyle = grad;
            ctx.lineWidth = 0.5;
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
          }
        }
      }
    }

    // ── 5c. Intra-region connections ──────────────────────────────

    for (const region of sortedRegions) {
      const { def, particles, activityLevel } = region;
      if (activityLevel < 0.02) continue;

      const { eRx } = ellipseRadii(def, minDim);
      const maxDist  = eRx * 1.6;
      const [r, g, b] = hexToRgb(def.color);

      for (let i = 0; i < particles.length; i++) {
        const pa = particles[i];
        if (!pa) continue;
        for (let j = i + 1; j < particles.length; j++) {
          const pb = particles[j];
          if (!pb) continue;
          const dx = pa.x - pb.x;
          const dy = pa.y - pb.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * activityLevel * 0.38;
            ctx.beginPath();
            ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
            ctx.lineWidth = 0.7;
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();
          }
        }
      }
    }

    // ── 5d. Neural signal sparks ──────────────────────────────────

    for (const spark of sparksRef.current) {
      const regionFrom = regionsRef.current[spark.fromIdx];
      const regionTo   = regionsRef.current[spark.toIdx];
      if (!regionFrom || !regionTo) continue;

      const x1 = regionFrom.def.cx * cw;
      const y1 = regionFrom.def.cy * ch;
      const x2 = regionTo.def.cx * cw;
      const y2 = regionTo.def.cy * ch;

      const sx = x1 + (x2 - x1) * spark.progress;
      const sy = y1 + (y2 - y1) * spark.progress;

      // Bell-curve opacity: fade in then fade out
      const bellAlpha = spark.alpha * Math.sin(spark.progress * Math.PI);

      const [r, g, b] = hexToRgb(spark.color);

      // Outer glow
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 12);
      glow.addColorStop(0, `rgba(${r},${g},${b},${bellAlpha * 0.6})`);
      glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.beginPath();
      ctx.fillStyle = glow;
      ctx.arc(sx, sy, 12, 0, Math.PI * 2);
      ctx.fill();

      // Bright core dot
      ctx.beginPath();
      ctx.fillStyle = `rgba(${r},${g},${b},${bellAlpha})`;
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── 5e. Particles ─────────────────────────────────────────────

    for (const region of sortedRegions) {
      const { def, particles, activityLevel } = region;
      const [r, g, b] = hexToRgb(def.color);
      const ds = depthScale(def.z ?? 0);
      const depthOpacityMult = Math.max(0.5, ds);

      for (const particle of particles) {
        const isPulsing   = particle.pulseTimer > 0;
        const pulseScale  = isPulsing ? 1 + 0.5 * particle.pulseIntensity * (particle.pulseTimer / 30) : 1;
        const radius      = particle.r * pulseScale;
        const baseOpacity = particle.opacity * Math.max(0.35, 0.4 + activityLevel * 0.6) * depthOpacityMult;
        const opacity     = isPulsing
          ? Math.min(1, baseOpacity + particle.pulseIntensity * 0.4)
          : baseOpacity;

        if (isPulsing) {
          const glow = ctx.createRadialGradient(
            particle.x, particle.y, 0,
            particle.x, particle.y, radius * 3,
          );
          glow.addColorStop(0, `rgba(${r},${g},${b},${opacity * 0.6})`);
          glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ctx.beginPath();
          ctx.fillStyle = glow;
          ctx.arc(particle.x, particle.y, radius * 3, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.beginPath();
        ctx.fillStyle = `rgba(${r},${g},${b},${opacity})`;
        ctx.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ── 5f. Region labels (always visible) ───────────────────────

    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const region of sortedRegions) {
      const { def, activityLevel } = region;
      const { eRy } = ellipseRadii(def, minDim);
      const lx = def.cx * cw;
      const ly = def.cy * ch + eRy + 12;
      // Minimum alpha 0.15 so labels are always readable
      const alpha = Math.max(0.35, clamp(activityLevel * 1.5, 0, 0.85));
      const [r, g, b] = hexToRgb(def.color);
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.fillText(def.label, lx, ly);
    }

    // ── 5g. Stats overlay ─────────────────────────────────────────

    const totalParticles   = regionsRef.current.reduce((s, rr) => s + rr.particles.length, 0);
    // Synapses = real sediment connections; minimum 12 (basal activity)
    const semanticSynapses = Math.max(12, p.sedimentLayers.marks.length + p.sedimentLayers.grooves.length);
    const { compassValue, biologicalAge = 0, vitality = null } = p;
    const generation = Math.max(1, p.generation);

    let badgeLabel: string;
    let badgeColor: string;
    if (biologicalAge >= SENESCENT_MIN) {
      badgeLabel = 'SENESCENT';
      badgeColor = '#f87171';
    } else if (biologicalAge >= JUVENILE_MAX) {
      badgeLabel = 'MATURE';
      badgeColor = '#60a5fa';
    } else {
      badgeLabel = 'JUVENILE';
      badgeColor = '#34d399';
    }

    // Vitality bar color thresholds
    let vitalityBarColor: string;
    if (vitality != null && vitality >= 0.5) {
      vitalityBarColor = '#34d399'; // green — healthy
    } else if (vitality != null && vitality >= 0.15) {
      vitalityBarColor = '#fbbf24'; // yellow — caution
    } else {
      vitalityBarColor = '#f87171'; // red — danger / no data
    }

    const lineH  = 15;
    const padX   = 10;
    const padY   = 10;
    const lines  = [
      `Neurons:    ${totalParticles}`,
      `Synapses:   ${semanticSynapses}`,
      `Generation: ${generation}`,
      `Compass:    ${compassValue.toFixed(2)}`,
      `Vitality:   ${vitality != null ? vitality.toFixed(2) : '—'}`,
    ];

    // Extra height: badge row (20) + vitality label (13) + bar (4) + spacing (6)
    const panelW = 148;
    const panelH = lines.length * lineH + 34 + 23;

    ctx.fillStyle = 'rgba(10,10,15,0.82)';
    ctx.beginPath();
    ctx.roundRect(padX, padY, panelW, panelH, 4);
    ctx.fill();

    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    lines.forEach((line, i) => {
      ctx.fillStyle = 'rgba(180,180,200,0.85)';
      ctx.fillText(line, padX + 8, padY + 8 + i * lineH);
    });

    const badgeY = padY + 8 + lines.length * lineH + 2;
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = badgeColor;
    ctx.fillText(`● ${badgeLabel}`, padX + 8, badgeY);

    // ── Vitality bar ──────────────────────────────────────────────
    const barLabelY = badgeY + 14;
    ctx.font = '9px monospace';
    ctx.fillStyle = 'rgba(140,140,160,0.75)';
    ctx.fillText('VITALITY', padX + 8, barLabelY);

    const barY    = barLabelY + 11;
    const barW    = 132;
    const barH    = 4;
    const barX    = padX + 8;
    const fillW   = vitality != null ? Math.max(0, Math.min(1, vitality)) * barW : 0;

    // Track (background)
    ctx.fillStyle = 'rgba(60,60,80,0.60)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 2);
    ctx.fill();

    // Fill
    if (fillW > 0) {
      ctx.fillStyle = vitalityBarColor;
      ctx.beginPath();
      ctx.roundRect(barX, barY, fillW, barH, 2);
      ctx.fill();
    }

    rafRef.current = requestAnimationFrame(drawFrame);
  }, []);

  // ── Setup canvas + ResizeObserver ──────────────────────────────

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = (entries?: ResizeObserverEntry[]) => {
      let w: number;
      let h: number;

      if (entries && entries.length > 0 && entries[0]) {
        const rect = entries[0].contentRect;
        w = rect.width;
        h = rect.height;
      } else {
        w = canvas.offsetWidth;
        h = canvas.offsetHeight;
      }

      if (w === 0 || h === 0) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width  = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width  = `${w}px`;
      canvas.style.height = `${h}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) ctx.scale(dpr, dpr);

      dimsRef.current = { w, h };
      initRegions(w, h);
    };

    const observer = new ResizeObserver((entries) => resize(entries));
    observer.observe(canvas);
    resize();

    rafRef.current = requestAnimationFrame(drawFrame);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(rafRef.current);
    };
  }, [drawFrame, initRegions]);

  return (
    <canvas
      ref={canvasRef}
      style={{ display: 'block', width: '100%', height: '100%', background: '#050507' }}
    />
  );
}
