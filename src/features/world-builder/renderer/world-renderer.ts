/**
 * ARIA World Builder — HTML5 Canvas 2D Rendering Engine
 *
 * Pure Canvas 2D renderer. Pixel art aesthetic with atmospheric effects.
 * No external dependencies — just the browser Canvas API.
 */

import type {
  ARIAWorldState,
  Artifact,
  Atmosphere,
  AmbientParticle,
  Echo,
  Inscription,
  LifecyclePhase,
  MaterialType,
  Position,
  Structure,
  StructureType,
  TerrainType,
  Tile,
  VisitorAction,
  VisitorFootprint,
  WorldWeather,
} from '../types/world.types';

// ── Interfaces ──────────────────────────────────────────────────

export interface RendererConfig {
  tileSize: number;
  viewportWidth: number;
  viewportHeight: number;
  pixelRatio: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

// ── Color Constants ─────────────────────────────────────────────

/** Exact hex values from spec section 5.2 */
const TERRAIN_COLORS: Record<TerrainType, { base: string; highlight: string; shadow: string }> = {
  void:       { base: '#0D0D0D', highlight: '#1A1A1A', shadow: '#000000' },
  earth:      { base: '#8B7355', highlight: '#A08B6D', shadow: '#6B5B45' },
  grass:      { base: '#4A7C3F', highlight: '#5A9C4F', shadow: '#3A6C2F' },
  stone:      { base: '#808080', highlight: '#909090', shadow: '#606060' },
  sand:       { base: '#DEB887', highlight: '#F0D0A0', shadow: '#C0A070' },
  water:      { base: '#4682B4', highlight: '#5692C4', shadow: '#3672A4' },
  deep_water: { base: '#1A3A5C', highlight: '#2A4A6C', shadow: '#0A2A4C' },
  marsh:      { base: '#556B2F', highlight: '#657B3F', shadow: '#455B1F' },
  crystal:    { base: '#E0E8FF', highlight: '#F0F8FF', shadow: '#C0D0EF' },
  ash:        { base: '#696969', highlight: '#797979', shadow: '#595959' },
  moss:       { base: '#6B8E23', highlight: '#7B9E33', shadow: '#5B7E13' },
  ruin_floor: { base: '#A0826D', highlight: '#B0927D', shadow: '#90725D' },
};

const MATERIAL_COLORS: Record<MaterialType, { base: string; highlight: string }> = {
  stone:      { base: '#808080', highlight: '#A0A0A0' },
  wood:       { base: '#8B6914', highlight: '#A08030' },
  crystal:    { base: '#B0C4DE', highlight: '#E0F0FF' },
  water:      { base: '#4682B4', highlight: '#6CA2D4' },
  ash:        { base: '#505050', highlight: '#707070' },
  void_glass: { base: '#2D1B4E', highlight: '#4D3B6E' },
};

const LIFECYCLE_COLORS: Record<LifecyclePhase, string> = {
  birth:      '#E0E8FF',
  growth:     '#6C5CE7',
  senescence: '#6C5CE7',
  dying:      '#6C5CE7',
};

/** Weather particle specs from section 5.4 */
const WEATHER_CONFIG: Record<WorldWeather, {
  color: string; alpha: number; count: number; speed: number; size: number; type: string;
} | null> = {
  clear:        null,
  cloudy:       null,
  rain:         { color: '#6CA2D4', alpha: 0.6, count: 100, speed: 4, size: 2, type: 'line' },
  storm:        { color: '#FFFFFF', alpha: 0.7, count: 200, speed: 6, size: 3, type: 'line' },
  fog:          { color: '#C0C0C0', alpha: 0.4, count: 0,   speed: 0, size: 0, type: 'overlay' },
  snow:         { color: '#FFFFFF', alpha: 0.8, count: 50,  speed: 1, size: 2, type: 'circle' },
  ash_fall:     { color: '#696969', alpha: 0.5, count: 80,  speed: 2, size: 1, type: 'square' },
  crystal_rain: { color: '#E0E8FF', alpha: 0.9, count: 30,  speed: 3, size: 3, type: 'diamond' },
  void_wind:    { color: '#2D1B4E', alpha: 0.6, count: 40,  speed: 3, size: 2, type: 'streak' },
};

const AMBIENT_CONFIG: Record<AmbientParticle, {
  color: string; alpha: number; size: number; behavior: string;
} | null> = {
  none:       null,
  dust:       { color: '#D2B48C', alpha: 0.3, size: 1, behavior: 'drift' },
  fireflies:  { color: '#FFFF00', alpha: 0.8, size: 2, behavior: 'float' },
  sparks:     { color: '#FF6347', alpha: 0.7, size: 1, behavior: 'rise' },
  snowflakes: { color: '#FFFFFF', alpha: 0.8, size: 2, behavior: 'fall' },
  ash:        { color: '#696969', alpha: 0.5, size: 1, behavior: 'fall' },
  crystals:   { color: '#E0E8FF', alpha: 0.8, size: 2, behavior: 'fall' },
  void_motes: { color: '#4B0082', alpha: 0.5, size: 2, behavior: 'orbit' },
};

// ── Particle System ─────────────────────────────────────────────

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  alpha: number;
}

const MAX_PARTICLES = 100;

// ── Helper Utilities ────────────────────────────────────────────

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.replace('#', ''), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

function darken(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const f = 1 - amount;
  return rgbToHex(
    Math.round(r * f),
    Math.round(g * f),
    Math.round(b * f),
  );
}

function desaturate(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const gray = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
  const f = amount;
  return rgbToHex(
    Math.round(r + (gray - r) * f),
    Math.round(g + (gray - g) * f),
    Math.round(b + (gray - b) * f),
  );
}

/** Seeded pseudo-random for deterministic tile patterns */
function seededRand(x: number, y: number, seed: number): number {
  let h = (seed * 374761393 + x * 668265263 + y * 2147483647) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

// ── WorldRenderer ───────────────────────────────────────────────

export class WorldRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: RendererConfig;

  // Offscreen cache for terrain
  private terrainCache: OffscreenCanvas | null = null;
  private terrainCacheKey = '';

  // Particle pools
  private weatherParticles: Particle[] = [];
  private ambientParticles: Particle[] = [];

  // Animation
  private animFrameId: number | null = null;
  private lastState: ARIAWorldState | null = null;
  private lastCamera: CameraState | null = null;
  private dirty = true;

  // Storm flash
  private stormFlashAlpha = 0;

  constructor(canvas: HTMLCanvasElement, config?: Partial<RendererConfig>) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('WorldRenderer: failed to get 2d context');
    this.ctx = ctx;

    const isMobile = canvas.width < 768;
    const defaultTileSize = isMobile ? 16 : 32;
    const pr = config?.pixelRatio ?? (typeof window !== 'undefined' ? window.devicePixelRatio : 1);

    this.config = {
      tileSize: config?.tileSize ?? defaultTileSize,
      viewportWidth: config?.viewportWidth ?? Math.ceil(canvas.width / defaultTileSize),
      viewportHeight: config?.viewportHeight ?? Math.ceil(canvas.height / defaultTileSize),
      pixelRatio: pr,
    };

    // Disable smoothing for crisp pixel art
    this.ctx.imageSmoothingEnabled = false;

    this.setupCanvas();
  }

  // ── Public API ──────────────────────────────────────────────

  render(state: ARIAWorldState, camera: CameraState, timestamp?: number): void {
    const ts = timestamp ?? performance.now();
    this.lastState = state;
    this.lastCamera = camera;

    const { ctx, canvas } = this;
    const { tileSize } = this.config;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Apply zoom
    if (camera.zoom !== 1) {
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      ctx.translate(cx, cy);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-cx, -cy);
    }

    // 1. Sky/Background
    this.renderSky(state.atmosphere);

    // Calculate visible tile range
    const startX = Math.floor(camera.x);
    const startY = Math.floor(camera.y);
    const endX = Math.min(startX + this.config.viewportWidth + 1, state.terrain.width);
    const endY = Math.min(startY + this.config.viewportHeight + 1, state.terrain.height);
    const offsetX = -(camera.x - startX) * tileSize;
    const offsetY = -(camera.y - startY) * tileSize;

    // 2. Terrain tiles
    this.renderTerrain(state, startX, startY, endX, endY, offsetX, offsetY, ts);

    // 3. Structures
    this.renderStructures(state, camera, offsetX, offsetY, startX, startY, endX, endY, ts);

    // 4. Artifacts
    this.renderArtifacts(state, camera, offsetX, offsetY, startX, startY, endX, endY, ts);

    // 5. Inscriptions
    this.renderInscriptions(state, camera, offsetX, offsetY, startX, startY, endX, endY);

    // 6. Echoes
    this.renderEchoes(state, camera, offsetX, offsetY, startX, startY, endX, endY, ts);

    // 7. ARIA Avatar
    this.renderARIA(state, camera, offsetX, offsetY, startX, startY, ts);

    // 8. Visitor Footprints
    this.renderFootprints(state, camera, offsetX, offsetY, startX, startY, endX, endY);

    // 9. Atmosphere overlay
    this.renderAtmosphereOverlay(state.atmosphere, ts);

    ctx.restore();
    this.dirty = false;
  }

  centerOn(position: Position): CameraState {
    return {
      x: position.x - this.config.viewportWidth / 2,
      y: position.y - this.config.viewportHeight / 2,
      zoom: 1,
    };
  }

  resize(width: number, height: number): void {
    const pr = this.config.pixelRatio;
    this.canvas.width = width * pr;
    this.canvas.height = height * pr;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.scale(pr, pr);
    this.ctx.imageSmoothingEnabled = false;

    const isMobile = width < 768;
    this.config.tileSize = isMobile ? 16 : 32;
    this.config.viewportWidth = Math.ceil(width / this.config.tileSize);
    this.config.viewportHeight = Math.ceil(height / this.config.tileSize);

    this.terrainCache = null;
    this.dirty = true;
  }

  destroy(): void {
    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.terrainCache = null;
    this.weatherParticles = [];
    this.ambientParticles = [];
    this.lastState = null;
    this.lastCamera = null;
  }

  // ── Setup ─────────────────────────────────────────────────────

  private setupCanvas(): void {
    const pr = this.config.pixelRatio;
    const { canvas } = this;
    const logicalW = canvas.width;
    const logicalH = canvas.height;
    canvas.width = logicalW * pr;
    canvas.height = logicalH * pr;
    canvas.style.width = `${logicalW}px`;
    canvas.style.height = `${logicalH}px`;
    this.ctx.scale(pr, pr);
    this.ctx.imageSmoothingEnabled = false;
  }

  // ── Layer 1: Sky ──────────────────────────────────────────────

  private renderSky(atmo: Atmosphere): void {
    const { ctx, canvas } = this;
    const w = canvas.width / this.config.pixelRatio;
    const h = canvas.height / this.config.pixelRatio;

    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, atmo.sky_color);
    gradient.addColorStop(1, darken(atmo.sky_color, 0.3));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  }

  // ── Layer 2: Terrain ──────────────────────────────────────────

  private renderTerrain(
    state: ARIAWorldState,
    startX: number, startY: number,
    endX: number, endY: number,
    offsetX: number, offsetY: number,
    ts: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;
    const seed = state.metadata.procedural_seed;

    for (let gy = startY; gy < endY; gy++) {
      for (let gx = startX; gx < endX; gx++) {
        if (gy < 0 || gx < 0 || gy >= state.terrain.height || gx >= state.terrain.width) continue;
        const tile = state.terrain.tiles[gy][gx];
        const px = offsetX + (gx - startX) * tileSize;
        const py = offsetY + (gy - startY) * tileSize;

        // Elevation offset: -2px per elevation level
        const elevOffset = -2 * tile.elevation;

        this.renderTile(ctx, tile, px, py + elevOffset, tileSize, seed, gx, gy, ts);
      }
    }
  }

  private renderTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    px: number, py: number,
    size: number,
    seed: number,
    gx: number, gy: number,
    ts: number,
  ): void {
    const colors = TERRAIN_COLORS[tile.terrain];
    let baseColor = colors.base;

    // Apply decay desaturation
    if (tile.decay > 0.2) {
      const saturation = 1 - tile.decay;
      baseColor = desaturate(baseColor, 1 - saturation);
    }

    // Base fill
    ctx.fillStyle = baseColor;
    ctx.fillRect(px, py, size, size);

    // Pixel-art pattern (2-4 detail pixels)
    this.renderTilePattern(ctx, tile.terrain, px, py, size, seed, gx, gy, colors, ts);

    // Fertility green overlay
    if (tile.fertility > 0) {
      ctx.fillStyle = `rgba(74, 124, 63, ${tile.fertility * 0.3})`;
      ctx.fillRect(px, py, size, size);
    }

    // Elevation shadow
    if (tile.elevation > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(tile.elevation * 0.05, 0.2)})`;
      ctx.fillRect(px + size - 2, py + 2, 2, size);
      ctx.fillRect(px + 2, py + size - 2, size, 2);
    }
  }

  private renderTilePattern(
    ctx: CanvasRenderingContext2D,
    terrain: TerrainType,
    px: number, py: number,
    size: number,
    seed: number,
    gx: number, gy: number,
    colors: { highlight: string; shadow: string },
    ts: number,
  ): void {
    const r1 = seededRand(gx, gy, seed);
    const r2 = seededRand(gx + 100, gy + 100, seed);
    const r3 = seededRand(gx + 200, gy + 200, seed);
    const ps = Math.max(2, size / 16); // pattern pixel size

    switch (terrain) {
      case 'void': {
        // Scattered dark dots
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size, py + r2 * size, ps, ps);
        ctx.fillRect(px + r3 * size, py + r1 * size, ps, ps);
        break;
      }
      case 'earth': {
        // Granular texture — multiple small dots
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size * 0.8, py + r2 * size * 0.8, ps, ps);
        ctx.fillStyle = colors.shadow;
        ctx.fillRect(px + r3 * size * 0.7, py + r1 * size * 0.6, ps, ps);
        ctx.fillRect(px + r2 * size * 0.5, py + r3 * size * 0.9, ps, ps);
        break;
      }
      case 'grass': {
        // Short vertical lines (blades)
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size * 0.8, py + r2 * size * 0.5, ps, ps * 2);
        ctx.fillRect(px + r3 * size * 0.6, py + r1 * size * 0.3, ps, ps * 2);
        ctx.fillStyle = colors.shadow;
        ctx.fillRect(px + r2 * size * 0.4, py + r3 * size * 0.7, ps, ps * 2);
        break;
      }
      case 'stone': {
        // Fine cracks
        ctx.strokeStyle = colors.shadow;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + r1 * size, py + r2 * size * 0.3);
        ctx.lineTo(px + r3 * size, py + r2 * size * 0.7);
        ctx.stroke();
        break;
      }
      case 'sand': {
        // Scattered dots
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size * 0.7, py + r2 * size * 0.5, ps, ps);
        ctx.fillRect(px + r2 * size * 0.3, py + r3 * size * 0.8, ps, ps);
        ctx.fillStyle = colors.shadow;
        ctx.fillRect(px + r3 * size * 0.9, py + r1 * size * 0.2, ps, ps);
        break;
      }
      case 'water': {
        // Animated wave — 2 frame oscillation
        const waveFrame = Math.floor(ts / 500) % 2;
        const wOff = waveFrame * 2;
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + wOff + r1 * size * 0.5, py + size * 0.3, ps * 3, ps);
        ctx.fillRect(px - wOff + r2 * size * 0.3, py + size * 0.6, ps * 3, ps);
        break;
      }
      case 'deep_water': {
        // Slow wave — 4 frame
        const dwFrame = Math.floor(ts / 800) % 4;
        const dwOff = Math.sin(dwFrame * Math.PI / 2) * 3;
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + dwOff + size * 0.2, py + size * 0.4, ps * 4, ps);
        break;
      }
      case 'marsh': {
        // Occasional bubble
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size * 0.6, py + r2 * size * 0.4, ps, ps);
        // Animate bubble pop
        if (Math.floor(ts / 2000 + r1 * 10) % 3 === 0) {
          ctx.fillStyle = colors.highlight;
          ctx.beginPath();
          ctx.arc(px + r3 * size * 0.5, py + r1 * size * 0.3, ps, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'crystal': {
        // Pulsating glow — 3 frames
        const cFrame = (Math.sin(ts / 600 + r1 * 6) + 1) / 2;
        ctx.fillStyle = `rgba(240, 248, 255, ${0.3 + cFrame * 0.4})`;
        ctx.fillRect(px + r1 * size * 0.5, py + r2 * size * 0.5, ps * 2, ps * 2);
        break;
      }
      case 'ash': {
        // Falling particles
        const aFall = ((ts / 300 + r1 * 100) % size);
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size * 0.7, py + aFall, ps, ps);
        ctx.fillRect(px + r3 * size * 0.3, py + (aFall + size * 0.5) % size, ps, ps);
        break;
      }
      case 'moss': {
        // Organic blobs
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(px + r1 * size * 0.6, py + r2 * size * 0.4, ps * 2, ps);
        ctx.fillRect(px + r1 * size * 0.5, py + r2 * size * 0.4 + ps, ps * 3, ps);
        ctx.fillStyle = colors.shadow;
        ctx.fillRect(px + r3 * size * 0.3, py + r3 * size * 0.7, ps * 2, ps);
        break;
      }
      case 'ruin_floor': {
        // Broken tile pattern — grid lines with gaps
        ctx.strokeStyle = colors.shadow;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + size * 0.5, py);
        ctx.lineTo(px + size * 0.5, py + size * r1 * 0.8);
        ctx.moveTo(px, py + size * 0.5);
        ctx.lineTo(px + size * r2 * 0.7, py + size * 0.5);
        ctx.stroke();
        break;
      }
    }
  }

  // ── Layer 3: Structures ───────────────────────────────────────

  private renderStructures(
    state: ARIAWorldState,
    camera: CameraState,
    offsetX: number, offsetY: number,
    startX: number, startY: number,
    endX: number, endY: number,
    ts: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;

    for (const structure of state.structures) {
      const sx = structure.position.x;
      const sy = structure.position.y;
      if (sx < startX || sx >= endX || sy < startY || sy >= endY) continue;

      const px = offsetX + (sx - startX) * tileSize;
      const py = offsetY + (sy - startY) * tileSize;
      const sw = structure.size.width * tileSize;
      const sh = structure.size.height * tileSize;

      const mat = structure.materials[0] ?? 'stone';
      const matColor = MATERIAL_COLORS[mat];

      // Integrity affects opacity
      const alpha = 0.3 + structure.integrity * 0.7;
      ctx.globalAlpha = alpha;

      // Inherited structures get a bluish tint overlay
      const baseColor = matColor.base;
      const highlightColor = matColor.highlight;

      this.renderStructureShape(ctx, structure.type, px, py, sw, sh, baseColor, highlightColor, ts);

      // Inherited tint
      if (structure.inherited) {
        ctx.fillStyle = 'rgba(100, 149, 237, 0.2)';
        ctx.fillRect(px, py, sw, sh);
      }

      // Decay visual effects
      if (structure.decay > 0.4) {
        this.renderStructureDecay(ctx, structure, px, py, sw, sh);
      }

      ctx.globalAlpha = 1;
    }
  }

  private renderStructureShape(
    ctx: CanvasRenderingContext2D,
    type: StructureType,
    px: number, py: number,
    w: number, h: number,
    base: string, highlight: string,
    ts: number,
  ): void {
    const ps = Math.max(2, w / 16); // pixel scale

    switch (type) {
      case 'tower': {
        // Tall rectangle with triangular top + circular window
        ctx.fillStyle = base;
        ctx.fillRect(px + w * 0.2, py + h * 0.3, w * 0.6, h * 0.7);
        // Triangular top (crenellations)
        ctx.fillStyle = highlight;
        ctx.beginPath();
        ctx.moveTo(px + w * 0.1, py + h * 0.3);
        ctx.lineTo(px + w * 0.5, py);
        ctx.lineTo(px + w * 0.9, py + h * 0.3);
        ctx.fill();
        // Window — flickering light
        const flicker = Math.sin(ts / 400) > 0 ? 0.8 : 0.5;
        ctx.fillStyle = `rgba(255, 200, 100, ${flicker})`;
        ctx.beginPath();
        ctx.arc(px + w * 0.5, py + h * 0.5, w * 0.1, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'bridge': {
        // Horizontal beam with arch
        ctx.fillStyle = base;
        ctx.fillRect(px, py + h * 0.3, w, h * 0.2);
        // Arch below
        ctx.strokeStyle = base;
        ctx.lineWidth = ps;
        ctx.beginPath();
        ctx.arc(px + w * 0.5, py + h * 0.5, w * 0.3, 0, Math.PI);
        ctx.stroke();
        break;
      }
      case 'shelter': {
        // Square base + triangle roof + door
        ctx.fillStyle = base;
        ctx.fillRect(px + w * 0.1, py + h * 0.4, w * 0.8, h * 0.6);
        // Roof
        ctx.fillStyle = highlight;
        ctx.beginPath();
        ctx.moveTo(px, py + h * 0.4);
        ctx.lineTo(px + w * 0.5, py + h * 0.05);
        ctx.lineTo(px + w, py + h * 0.4);
        ctx.fill();
        // Door
        ctx.fillStyle = darken(base, 0.3);
        ctx.fillRect(px + w * 0.4, py + h * 0.65, w * 0.2, h * 0.35);
        break;
      }
      case 'monument': {
        // Obelisk — thin tall pillar with golden top
        ctx.fillStyle = base;
        ctx.fillRect(px + w * 0.35, py + h * 0.15, w * 0.3, h * 0.85);
        // Pyramidal top
        ctx.fillStyle = '#FFD700';
        ctx.beginPath();
        ctx.moveTo(px + w * 0.3, py + h * 0.15);
        ctx.lineTo(px + w * 0.5, py);
        ctx.lineTo(px + w * 0.7, py + h * 0.15);
        ctx.fill();
        // Pulsating glow
        const mGlow = (Math.sin(ts / 800) + 1) / 2;
        ctx.fillStyle = `rgba(255, 215, 0, ${mGlow * 0.3})`;
        ctx.beginPath();
        ctx.arc(px + w * 0.5, py + h * 0.1, w * 0.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'garden': {
        // Green square with flower dots + wooden border
        ctx.fillStyle = '#4A7C3F';
        ctx.fillRect(px + ps, py + ps, w - ps * 2, h - ps * 2);
        // Wooden border
        ctx.strokeStyle = MATERIAL_COLORS.wood.base;
        ctx.lineWidth = ps;
        ctx.strokeRect(px + ps * 0.5, py + ps * 0.5, w - ps, h - ps);
        // Flower dots — oscillating
        const fOff = Math.sin(ts / 500) * ps;
        const flowerColors = ['#FF6B6B', '#FFE66D', '#A8E6CF', '#DDA0DD'];
        for (let fi = 0; fi < 4; fi++) {
          ctx.fillStyle = flowerColors[fi];
          const fx = px + w * (0.2 + (fi % 2) * 0.5) + fOff * (fi % 2 ? 1 : -1);
          const fy = py + h * (0.3 + Math.floor(fi / 2) * 0.4);
          ctx.fillRect(fx, fy, ps * 2, ps * 2);
        }
        break;
      }
      case 'observatory': {
        // Square base + circular dome + telescope
        ctx.fillStyle = base;
        ctx.fillRect(px + w * 0.15, py + h * 0.5, w * 0.7, h * 0.5);
        // Dome
        ctx.fillStyle = highlight;
        ctx.beginPath();
        ctx.arc(px + w * 0.5, py + h * 0.5, w * 0.35, Math.PI, 0);
        ctx.fill();
        // Telescope — slow rotation
        const tAngle = (ts / 3000) % (Math.PI * 2);
        ctx.strokeStyle = darken(base, 0.2);
        ctx.lineWidth = ps;
        ctx.beginPath();
        ctx.moveTo(px + w * 0.5, py + h * 0.35);
        ctx.lineTo(
          px + w * 0.5 + Math.cos(tAngle) * w * 0.25,
          py + h * 0.35 + Math.sin(tAngle) * h * 0.15,
        );
        ctx.stroke();
        break;
      }
      case 'library': {
        // Rectangle with shelves + arched door
        ctx.fillStyle = base;
        ctx.fillRect(px + w * 0.05, py + h * 0.2, w * 0.9, h * 0.8);
        // Shelves (horizontal lines = books)
        ctx.strokeStyle = highlight;
        ctx.lineWidth = ps * 0.5;
        for (let si = 0; si < 3; si++) {
          const sy = py + h * (0.3 + si * 0.18);
          ctx.beginPath();
          ctx.moveTo(px + w * 0.15, sy);
          ctx.lineTo(px + w * 0.85, sy);
          ctx.stroke();
        }
        // Arched door
        ctx.fillStyle = darken(base, 0.3);
        ctx.fillRect(px + w * 0.35, py + h * 0.65, w * 0.3, h * 0.35);
        ctx.beginPath();
        ctx.arc(px + w * 0.5, py + h * 0.65, w * 0.15, Math.PI, 0);
        ctx.fill();
        break;
      }
      case 'wall': {
        // Solid block with brick texture
        ctx.fillStyle = base;
        ctx.fillRect(px, py + h * 0.2, w, h * 0.6);
        // Brick lines
        ctx.strokeStyle = darken(base, 0.15);
        ctx.lineWidth = 1;
        const brickH = h * 0.15;
        for (let bi = 0; bi < 4; bi++) {
          const by = py + h * 0.2 + bi * brickH;
          ctx.beginPath();
          ctx.moveTo(px, by);
          ctx.lineTo(px + w, by);
          ctx.stroke();
          // Vertical joint offset per row
          const jOffset = (bi % 2) * w * 0.5;
          ctx.beginPath();
          ctx.moveTo(px + w * 0.33 + jOffset, by);
          ctx.lineTo(px + w * 0.33 + jOffset, by + brickH);
          ctx.stroke();
        }
        break;
      }
      case 'path': {
        // Dotted line along tiles
        ctx.fillStyle = highlight;
        const dotCount = Math.max(3, Math.floor(w / (ps * 3)));
        for (let di = 0; di < dotCount; di++) {
          const dx = px + (di / dotCount) * w + ps;
          ctx.fillRect(dx, py + h * 0.4, ps * 1.5, ps * 1.5);
        }
        break;
      }
      case 'gate': {
        // Arch with pillars
        ctx.fillStyle = base;
        // Left pillar
        ctx.fillRect(px + w * 0.1, py + h * 0.2, w * 0.2, h * 0.8);
        // Right pillar
        ctx.fillRect(px + w * 0.7, py + h * 0.2, w * 0.2, h * 0.8);
        // Arch
        ctx.strokeStyle = highlight;
        ctx.lineWidth = ps * 1.5;
        ctx.beginPath();
        ctx.arc(px + w * 0.5, py + h * 0.35, w * 0.3, Math.PI, 0);
        ctx.stroke();
        // Glow effect
        const gGlow = (Math.sin(ts / 600) + 1) / 2;
        ctx.fillStyle = `rgba(255, 255, 200, ${gGlow * 0.2})`;
        ctx.fillRect(px + w * 0.3, py + h * 0.2, w * 0.4, h * 0.6);
        break;
      }
    }
  }

  private renderStructureDecay(
    ctx: CanvasRenderingContext2D,
    structure: Structure,
    px: number, py: number,
    w: number, h: number,
  ): void {
    const decay = structure.decay;
    const seed = (structure.position.x * 73 + structure.position.y * 137) | 0;

    // Darkening overlay
    ctx.fillStyle = `rgba(0, 0, 0, ${decay * 0.3})`;
    ctx.fillRect(px, py, w, h);

    // Random transparent pixels (missing chunks) for high decay
    if (decay > 0.6) {
      const chunkCount = Math.floor(decay * 10);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (let ci = 0; ci < chunkCount; ci++) {
        const cx = px + seededRand(ci, seed, 42) * w;
        const cy = py + seededRand(seed, ci, 42) * h;
        const cs = 2 + seededRand(ci, ci, seed) * 4;
        ctx.fillStyle = 'rgba(0,0,0,1)';
        ctx.fillRect(cx, cy, cs, cs);
      }
      ctx.restore();
    }

    // Crack lines for medium decay
    if (decay > 0.4) {
      ctx.strokeStyle = `rgba(0, 0, 0, ${decay * 0.5})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + w * 0.2, py + h * 0.3);
      ctx.lineTo(px + w * 0.5, py + h * 0.6);
      ctx.lineTo(px + w * 0.7, py + h * 0.5);
      ctx.stroke();
    }
  }

  // ── Layer 4: Artifacts ────────────────────────────────────────

  private renderArtifacts(
    state: ARIAWorldState,
    camera: CameraState,
    offsetX: number, offsetY: number,
    startX: number, startY: number,
    endX: number, endY: number,
    ts: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;

    for (const artifact of state.artifacts) {
      const ax = artifact.position.x;
      const ay = artifact.position.y;
      if (ax < startX || ax >= endX || ay < startY || ay >= endY) continue;

      const px = offsetX + (ax - startX) * tileSize + tileSize / 2;
      const py = offsetY + (ay - startY) * tileSize + tileSize / 2;

      const lum = artifact.luminosity;
      if (lum <= 0) continue;

      // Glow effect
      const pulsePhase = Math.sin(ts / 800 + artifact.position.x * 2.5) * 0.5 + 0.5;
      const glowRadius = lum * tileSize * 0.8 + pulsePhase * tileSize * 0.2;

      ctx.save();
      ctx.shadowColor = this.getArtifactColor(artifact);
      ctx.shadowBlur = lum * 20;

      // Glow halo
      const gradient = ctx.createRadialGradient(px, py, 0, px, py, glowRadius);
      const color = hexToRgb(this.getArtifactColor(artifact));
      gradient.addColorStop(0, `rgba(${color.r}, ${color.g}, ${color.b}, ${lum * 0.4})`);
      gradient.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(px - glowRadius, py - glowRadius, glowRadius * 2, glowRadius * 2);

      // Diamond shape
      const dSize = tileSize * 0.2 + pulsePhase * 2;
      ctx.fillStyle = this.getArtifactColor(artifact);
      ctx.beginPath();
      ctx.moveTo(px, py - dSize);
      ctx.lineTo(px + dSize, py);
      ctx.lineTo(px, py + dSize);
      ctx.lineTo(px - dSize, py);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  private getArtifactColor(artifact: Artifact): string {
    // Color based on signal form
    switch (artifact.content.signal_form) {
      case 'image':     return '#FFD700';
      case 'sensation': return '#FF6B6B';
      case 'fragment':  return '#87CEEB';
      case 'echo':      return '#DDA0DD';
      case 'tension':   return '#FF4500';
      case 'pull':      return '#00CED1';
      default:          return '#FFFFFF';
    }
  }

  // ── Layer 5: Inscriptions ─────────────────────────────────────

  private renderInscriptions(
    state: ARIAWorldState,
    camera: CameraState,
    offsetX: number, offsetY: number,
    startX: number, startY: number,
    endX: number, endY: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;

    const surfaceColors: Record<string, string> = {
      stone: '#808080',
      wood:  '#8B6914',
      water: '#4682B4',
    };

    for (const inscription of state.inscriptions) {
      const ix = inscription.position.x;
      const iy = inscription.position.y;
      if (ix < startX || ix >= endX || iy < startY || iy >= endY) continue;

      const px = offsetX + (ix - startX) * tileSize;
      const py = offsetY + (iy - startY) * tileSize;

      const color = surfaceColors[inscription.surface] ?? '#808080';
      const alpha = inscription.legibility;

      ctx.globalAlpha = alpha;

      // Small marker rectangle
      const mSize = tileSize * 0.3;
      ctx.fillStyle = color;
      ctx.fillRect(
        px + tileSize * 0.5 - mSize / 2,
        py + tileSize * 0.5 - mSize / 2,
        mSize,
        mSize,
      );

      // Tiny line detail (text representation)
      ctx.strokeStyle = darken(color, 0.3);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + tileSize * 0.35, py + tileSize * 0.5);
      ctx.lineTo(px + tileSize * 0.65, py + tileSize * 0.5);
      ctx.stroke();

      ctx.globalAlpha = 1;
    }
  }

  // ── Layer 6: Echoes ───────────────────────────────────────────

  private renderEchoes(
    state: ARIAWorldState,
    camera: CameraState,
    offsetX: number, offsetY: number,
    startX: number, startY: number,
    endX: number, endY: number,
    ts: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;

    for (const echo of state.echoes) {
      const ex = echo.position.x;
      const ey = echo.position.y;
      if (ex < startX || ex >= endX || ey < startY || ey >= endY) continue;
      if (echo.opacity <= 0) continue;

      const px = offsetX + (ex - startX) * tileSize + tileSize / 2;

      // Bob animation — floating effect
      const bobOffset = Math.sin(ts / 1000 + echo.position.x * 3) * 3;
      const py = offsetY + (ey - startY) * tileSize + tileSize / 2 + bobOffset;

      ctx.globalAlpha = echo.opacity;

      // 5x7 humanoid silhouette, scaled to tile
      const scale = tileSize / 16;
      this.drawGhostlyFigure(ctx, px, py, scale, '#B0C4DE');

      ctx.globalAlpha = 1;
    }
  }

  /** Draws a simple 5x7 pixel humanoid silhouette centered at (cx, cy) */
  private drawGhostlyFigure(
    ctx: CanvasRenderingContext2D,
    cx: number, cy: number,
    scale: number,
    color: string,
  ): void {
    ctx.fillStyle = color;
    const ps = scale; // pixel size at scale

    // Sprite layout (5 wide x 7 tall, centered)
    // Row 0:   . X X X .   (head)
    // Row 1:   . X X X .
    // Row 2:   . . X . .   (neck)
    // Row 3:   X X X X X   (arms)
    // Row 4:   . . X . .   (torso)
    // Row 5:   . X . X .   (legs)
    // Row 6:   . X . X .

    const sprite = [
      [0,1,1,1,0],
      [0,1,1,1,0],
      [0,0,1,0,0],
      [1,1,1,1,1],
      [0,0,1,0,0],
      [0,1,0,1,0],
      [0,1,0,1,0],
    ];

    const ox = cx - 2.5 * ps;
    const oy = cy - 3.5 * ps;

    for (let row = 0; row < sprite.length; row++) {
      for (let col = 0; col < sprite[row].length; col++) {
        if (sprite[row][col]) {
          ctx.fillRect(ox + col * ps, oy + row * ps, ps, ps);
        }
      }
    }
  }

  // ── Layer 7: ARIA Avatar ──────────────────────────────────────

  private renderARIA(
    state: ARIAWorldState,
    camera: CameraState,
    offsetX: number, offsetY: number,
    startX: number, startY: number,
    ts: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;

    const ax = state.aria_position.x;
    const ay = state.aria_position.y;

    const px = offsetX + (ax - startX) * tileSize + tileSize / 2;
    const py = offsetY + (ay - startY) * tileSize + tileSize / 2;

    const phase = state.metadata.lifecycle_phase;
    const color = LIFECYCLE_COLORS[phase];

    // Breathing animation — subtle scale pulse
    const breathScale = 1 + Math.sin(ts / 1200) * 0.05;

    ctx.save();
    ctx.translate(px, py);
    ctx.scale(breathScale, breathScale);

    // Glow effect from dominant pillar
    const pillarColor = this.getPillarColor(state.atmosphere.emotional_source.dominant_pillar);
    ctx.shadowColor = pillarColor;
    ctx.shadowBlur = 12;

    // Phase-specific rendering
    switch (phase) {
      case 'birth': {
        // Small sphere (8x8) with white halo
        const radius = tileSize * 0.25;
        ctx.fillStyle = '#E0E8FF';
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        // Halo pulse
        const haloPulse = (Math.sin(ts / 1500) + 1) / 2;
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.3 + haloPulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 4 + haloPulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'growth': {
        // 7x9 humanoid sprite
        const scale = tileSize / 14;
        this.drawARIASprite(ctx, 0, 0, scale, color, ts);
        break;
      }
      case 'senescence': {
        // Slightly hunched figure, slower, with falling particles
        const scale = tileSize / 14;
        const desatColor = desaturate(color, 0.3);
        this.drawARIASprite(ctx, 0, 1, scale, desatColor, ts);
        // Falling particles
        const pCount = 3;
        for (let pi = 0; pi < pCount; pi++) {
          const pOff = ((ts / 500 + pi * 200) % 20) - 10;
          ctx.fillStyle = `rgba(108, 92, 231, ${0.3 - Math.abs(pOff) / 40})`;
          ctx.fillRect(-5 + pi * 4, pOff, 2, 2);
        }
        break;
      }
      case 'dying': {
        // Fragmenting figure — intermittent opacity
        const scale = tileSize / 14;
        const flicker = Math.sin(ts / 150) > 0 ? 0.8 : 0.4;
        ctx.globalAlpha = flicker;
        this.drawARIASprite(ctx, 0, 0, scale, color, ts);
        // Fragments detaching
        const fragCount = 5;
        for (let fi = 0; fi < fragCount; fi++) {
          const angle = (ts / 800 + fi * Math.PI * 2 / fragCount) % (Math.PI * 2);
          const dist = 5 + (ts / 200 + fi * 50) % 15;
          ctx.fillStyle = `rgba(108, 92, 231, ${0.5 - dist / 40})`;
          ctx.fillRect(Math.cos(angle) * dist, Math.sin(angle) * dist, 2, 2);
        }
        ctx.globalAlpha = 1;
        break;
      }
    }

    ctx.shadowBlur = 0;
    ctx.restore();
  }

  /** 7x9 ARIA humanoid sprite */
  private drawARIASprite(
    ctx: CanvasRenderingContext2D,
    cx: number, cy: number,
    scale: number,
    color: string,
    _ts: number,
  ): void {
    ctx.fillStyle = color;
    const ps = scale;

    // 7 wide x 9 tall
    const sprite = [
      [0,0,1,1,1,0,0],
      [0,1,1,1,1,1,0],
      [0,0,1,1,1,0,0],
      [0,0,0,1,0,0,0],
      [0,1,1,1,1,1,0],
      [1,0,0,1,0,0,1],
      [0,0,0,1,0,0,0],
      [0,0,1,0,1,0,0],
      [0,1,0,0,0,1,0],
    ];

    const ox = cx - 3.5 * ps;
    const oy = cy - 4.5 * ps;

    for (let row = 0; row < sprite.length; row++) {
      for (let col = 0; col < sprite[row].length; col++) {
        if (sprite[row][col]) {
          ctx.fillRect(ox + col * ps, oy + row * ps, ps, ps);
        }
      }
    }
  }

  private getPillarColor(pillar: string): string {
    switch (pillar) {
      case 'curiosity':  return '#FFD700';
      case 'empathy':    return '#FF69B4';
      case 'resilience': return '#32CD32';
      case 'integrity':  return '#4169E1';
      case 'creativity': return '#FF8C00';
      default:           return '#FFFFFF';
    }
  }

  // ── Layer 8: Visitor Footprints ───────────────────────────────

  private renderFootprints(
    state: ARIAWorldState,
    camera: CameraState,
    offsetX: number, offsetY: number,
    startX: number, startY: number,
    endX: number, endY: number,
  ): void {
    const { ctx } = this;
    const { tileSize } = this.config;

    for (const fp of state.visitor_footprints) {
      const fx = fp.position.x;
      const fy = fp.position.y;
      if (fx < startX || fx >= endX || fy < startY || fy >= endY) continue;

      const px = offsetX + (fx - startX) * tileSize + tileSize / 2;
      const py = offsetY + (fy - startY) * tileSize + tileSize / 2;
      const s = tileSize * 0.15; // tiny marker size

      this.renderFootprintIcon(ctx, fp.action, px, py, s);
    }
  }

  private renderFootprintIcon(
    ctx: CanvasRenderingContext2D,
    action: VisitorAction,
    cx: number, cy: number,
    s: number,
  ): void {
    switch (action) {
      case 'plant_tree': {
        // Tiny green triangle (tree)
        ctx.fillStyle = '#4CAF50';
        ctx.beginPath();
        ctx.moveTo(cx, cy - s * 1.5);
        ctx.lineTo(cx + s, cy + s);
        ctx.lineTo(cx - s, cy + s);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'leave_message': {
        // Tiny scroll (rectangle)
        ctx.fillStyle = '#D2B48C';
        ctx.fillRect(cx - s * 0.8, cy - s, s * 1.6, s * 2);
        // Line on scroll
        ctx.strokeStyle = '#8B6914';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.4, cy);
        ctx.lineTo(cx + s * 0.4, cy);
        ctx.stroke();
        break;
      }
      case 'build_cairn': {
        // Tiny stack of circles (stones)
        ctx.fillStyle = '#9E9E9E';
        ctx.beginPath();
        ctx.arc(cx, cy + s * 0.5, s * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy - s * 0.2, s * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy - s * 0.7, s * 0.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }
  }

  // ── Layer 9: Atmosphere Overlay ───────────────────────────────

  private renderAtmosphereOverlay(atmo: Atmosphere, ts: number): void {
    const { ctx, canvas } = this;
    const pr = this.config.pixelRatio;
    const w = canvas.width / pr;
    const h = canvas.height / pr;

    // Light intensity — darkness overlay
    const darkness = 1 - atmo.light_intensity;
    if (darkness > 0.01) {
      ctx.fillStyle = `rgba(0, 0, 0, ${darkness * 0.6})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Time of day color temperature
    this.renderTimeOfDayTint(ctx, atmo.time_of_day, w, h);

    // Weather particles
    this.updateAndRenderWeather(ctx, atmo.weather, w, h, ts);

    // Ambient particles
    this.updateAndRenderAmbient(ctx, atmo.ambient_particles, w, h, ts);
  }

  private renderTimeOfDayTint(
    ctx: CanvasRenderingContext2D,
    time: string,
    w: number, h: number,
  ): void {
    switch (time) {
      case 'dawn':
        ctx.fillStyle = 'rgba(255, 140, 60, 0.08)';
        ctx.fillRect(0, 0, w, h);
        break;
      case 'dusk':
        ctx.fillStyle = 'rgba(255, 100, 50, 0.10)';
        ctx.fillRect(0, 0, w, h);
        break;
      case 'night':
      case 'deep_night':
        ctx.fillStyle = 'rgba(25, 25, 80, 0.15)';
        ctx.fillRect(0, 0, w, h);
        break;
    }
  }

  // ── Weather Particles ─────────────────────────────────────────

  private updateAndRenderWeather(
    ctx: CanvasRenderingContext2D,
    weather: WorldWeather,
    w: number, h: number,
    ts: number,
  ): void {
    const config = WEATHER_CONFIG[weather];
    if (!config) {
      this.weatherParticles = [];
      return;
    }

    // Special case: fog is an overlay, not particles
    if (config.type === 'overlay') {
      this.renderFog(ctx, config.color, config.alpha, w, h);
      return;
    }

    // Storm flash
    if (weather === 'storm') {
      if (Math.random() < 0.005) {
        this.stormFlashAlpha = 0.7;
      }
      if (this.stormFlashAlpha > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${this.stormFlashAlpha})`;
        ctx.fillRect(0, 0, w, h);
        this.stormFlashAlpha -= 0.05;
      }
    }

    const targetCount = Math.min(config.count, MAX_PARTICLES);

    // Spawn particles as needed
    while (this.weatherParticles.length < targetCount) {
      this.weatherParticles.push(this.spawnWeatherParticle(config, w, h));
    }

    // Trim excess
    if (this.weatherParticles.length > targetCount) {
      this.weatherParticles.length = targetCount;
    }

    const { r, g, b } = hexToRgb(config.color);

    for (let i = this.weatherParticles.length - 1; i >= 0; i--) {
      const p = this.weatherParticles[i];

      // Update position
      p.x += p.vx;
      p.y += p.vy;
      p.life--;

      // Recycle if out of bounds or dead
      if (p.x < -10 || p.x > w + 10 || p.y > h + 10 || p.life <= 0) {
        this.weatherParticles[i] = this.spawnWeatherParticle(config, w, h);
        continue;
      }

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${config.alpha * (p.life / p.maxLife)})`;
      ctx.strokeStyle = ctx.fillStyle;

      switch (config.type) {
        case 'line': {
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.5, p.y - p.vy * 0.5);
          ctx.stroke();
          break;
        }
        case 'circle': {
          ctx.beginPath();
          ctx.arc(p.x, p.y, config.size, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'square': {
          ctx.fillRect(p.x, p.y, config.size, config.size);
          break;
        }
        case 'diamond': {
          const ds = config.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - ds);
          ctx.lineTo(p.x + ds, p.y);
          ctx.lineTo(p.x, p.y + ds);
          ctx.lineTo(p.x - ds, p.y);
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'streak': {
          // Void wind — dark streaks with variable speed
          const angle = Math.sin(ts / 500 + p.x * 0.01) * 0.3;
          ctx.lineWidth = config.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(angle) * 8, p.y + Math.sin(angle) * 2);
          ctx.stroke();
          break;
        }
      }
    }
  }

  private spawnWeatherParticle(
    config: NonNullable<(typeof WEATHER_CONFIG)[WorldWeather]>,
    w: number, h: number,
  ): Particle {
    const life = 60 + Math.random() * 120;
    return {
      x: Math.random() * (w + 20) - 10,
      y: -Math.random() * 20,
      vx: config.type === 'line' ? -config.speed * 0.3 : (Math.random() - 0.5) * 0.5,
      vy: config.speed * (0.8 + Math.random() * 0.4),
      life,
      maxLife: life,
      size: config.size,
      alpha: config.alpha,
    };
  }

  private renderFog(
    ctx: CanvasRenderingContext2D,
    color: string,
    alpha: number,
    w: number, h: number,
  ): void {
    const { r, g, b } = hexToRgb(color);

    // Gradient from edges inward
    // Top edge
    const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.4);
    topGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
    topGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, w, h * 0.4);

    // Bottom edge
    const botGrad = ctx.createLinearGradient(0, h * 0.6, 0, h);
    botGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    botGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${alpha})`);
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, h * 0.6, w, h * 0.4);

    // Left edge
    const leftGrad = ctx.createLinearGradient(0, 0, w * 0.3, 0);
    leftGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.6})`);
    leftGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, w * 0.3, h);

    // Right edge
    const rightGrad = ctx.createLinearGradient(w * 0.7, 0, w, 0);
    rightGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    rightGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${alpha * 0.6})`);
    ctx.fillStyle = rightGrad;
    ctx.fillRect(w * 0.7, 0, w * 0.3, h);

    // Slight overall haze
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha * 0.15})`;
    ctx.fillRect(0, 0, w, h);
  }

  // ── Ambient Particles ─────────────────────────────────────────

  private updateAndRenderAmbient(
    ctx: CanvasRenderingContext2D,
    particleType: AmbientParticle,
    w: number, h: number,
    ts: number,
  ): void {
    const config = AMBIENT_CONFIG[particleType];
    if (!config) {
      this.ambientParticles = [];
      return;
    }

    const targetCount = Math.min(20, MAX_PARTICLES - this.weatherParticles.length);

    while (this.ambientParticles.length < targetCount) {
      this.ambientParticles.push(this.spawnAmbientParticle(config, w, h));
    }

    if (this.ambientParticles.length > targetCount) {
      this.ambientParticles.length = targetCount;
    }

    const { r, g, b } = hexToRgb(config.color);

    for (let i = this.ambientParticles.length - 1; i >= 0; i--) {
      const p = this.ambientParticles[i];
      p.life--;

      switch (config.behavior) {
        case 'drift':
          p.x += Math.sin(ts / 2000 + i) * 0.3;
          p.y += 0.1;
          break;
        case 'float':
          p.x += Math.sin(ts / 1500 + i * 2) * 0.5;
          p.y += Math.cos(ts / 1800 + i * 3) * 0.3;
          break;
        case 'rise':
          p.y -= 1 + Math.random() * 0.5;
          p.x += (Math.random() - 0.5) * 0.5;
          break;
        case 'fall':
          p.y += 0.5 + Math.random() * 0.3;
          p.x += Math.sin(ts / 1000 + i) * 0.2;
          break;
        case 'orbit': {
          const angle = ts / 2000 + i * Math.PI * 2 / targetCount;
          const radius = 30 + i * 5;
          p.x = w / 2 + Math.cos(angle) * radius;
          p.y = h / 2 + Math.sin(angle) * radius;
          break;
        }
      }

      // Recycle
      if (p.x < -10 || p.x > w + 10 || p.y < -10 || p.y > h + 10 || p.life <= 0) {
        this.ambientParticles[i] = this.spawnAmbientParticle(config, w, h);
        continue;
      }

      // Fireflies flicker
      let alpha = config.alpha * (p.life / p.maxLife);
      if (config.behavior === 'float') {
        alpha *= (Math.sin(ts / 300 + i * 5) + 1) / 2;
      }

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;

      if (config.behavior === 'float' || particleType === 'crystals' || particleType === 'void_motes') {
        // Diamond/circle for special particles
        ctx.beginPath();
        ctx.arc(p.x, p.y, config.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(p.x, p.y, config.size, config.size);
      }
    }
  }

  private spawnAmbientParticle(
    config: NonNullable<(typeof AMBIENT_CONFIG)[AmbientParticle]>,
    w: number, h: number,
  ): Particle {
    const life = 120 + Math.random() * 180;
    return {
      x: Math.random() * w,
      y: config.behavior === 'rise' ? h + 5 : Math.random() * h,
      vx: 0,
      vy: 0,
      life,
      maxLife: life,
      size: config.size,
      alpha: config.alpha,
    };
  }
}
