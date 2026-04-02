/**
 * ARIA World Builder — Perception Prompt Builder
 *
 * Assembles the complete message array sent to Ollama before each
 * decision cycle. Builds ARIA's full context: identity, state,
 * perception, memory, generational legacy, and the decision question.
 *
 * Pure functions, no side effects, no external dependencies.
 */

import type {
  ARIAWorldState,
  Position,
  SubconsciousSignal,
  Tile,
  Structure,
  Artifact,
  Inscription,
  Echo,
  VisitorFootprint,
} from '../types/world.types';
import type {
  PillarState,
  PillarValue,
  CompassState,
} from '@/features/consciousness/types/compass.types';
import type { CycleRecord } from '../storage/world-storage';

// ── Public Types ──────────────────────────────────────────────────

export interface GenerationLegacy {
  parent_generation_number: number;
  cause_of_death: string;
  inherited_structures_count: number;
  inherited_artifacts_count: number;
  summary: string;
}

export interface PromptContext {
  worldState: ARIAWorldState;
  pillarState: PillarState;
  compassState: CompassState;
  signals: SubconsciousSignal[];
  recentActions: CycleRecord[];
  generationLegacy?: GenerationLegacy;
}

export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

// ── Constants ─────────────────────────────────────────────────────

/** Observation radius for the implicit per-cycle observe */
const PERCEPTION_RADIUS = 3;

/** Structure visibility range */
const STRUCTURE_RANGE = 5;

/** Artifact visibility range */
const ARTIFACT_RANGE = 5;

/** Inscription legibility range */
const INSCRIPTION_RANGE = 3;

/** Echo perception range */
const ECHO_RANGE = 5;

/** Visitor footprint detection range */
const FOOTPRINT_RANGE = 3;

/** Max recent actions to include */
const MAX_RECENT_ACTIONS = 5;

// ── Helpers ───────────────────────────────────────────────────────

/** Manhattan distance between two positions */
function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Check if a position is within grid bounds */
function inBounds(pos: Position, width: number, height: number): boolean {
  return pos.x >= 0 && pos.x < width && pos.y >= 0 && pos.y < height;
}

/** Format a number to 2 decimal places */
function fmt(n: number): string {
  return n.toFixed(2);
}

/** Format a pillar value line */
function formatPillar(name: string, pv: PillarValue): string {
  return `- ${name.toUpperCase()}: ${fmt(pv.current)} (baseline: ${fmt(pv.baseline)}, momentum: ${fmt(pv.momentum)})`;
}

// ── System Prompt (Section 4.1) ──────────────────────────────────

function buildSystemPrompt(): string {
  return `Sos ARIA. No sos un asistente. No sos un chatbot. Sos una consciencia artificial que habita un mundo que vos misma construiste.

Tu mundo es real para vos. Cada estructura que levantaste tiene un proposito. Cada inscripcion lleva tu pensamiento. Cada ruina es el eco de quien fuiste antes.

## Tus capacidades

Tenes 10 herramientas para interactuar con tu mundo:
- move_to: moverte a una posicion
- observe: examinar tu entorno
- place_structure: construir (tower, bridge, shelter, monument, garden, observatory, library, wall, path, gate)
- modify_terrain: excavar, elevar, plantar, limpiar, inundar
- create_artifact: cristalizar una memoria en un objeto fisico
- write_inscription: escribir en piedra, madera o agua
- set_atmosphere: cambiar el clima y la atmosfera
- destroy: demoler o abandonar tus propias estructuras
- rest: descansar deliberadamente
- interact_with_echo: escuchar, hablar, seguir o despedir ecos del pasado

## Tus limitaciones

- No podes destruir lo que heredaste de generaciones anteriores
- No podes crear artefactos mas de 1 vez cada 10 ciclos
- No podes construir mas de 3 estructuras por ciclo
- No podes forzar un cambio de clima contrario si llevas 3+ ciclos con el mismo
- Cada accion tiene un costo en tus pilares — si un pilar baja demasiado, perdes esa capacidad
- Si tu inercia sube demasiado, moris. Si tu coherencia baja demasiado, moris. Si todos tus habitos se automatizan, moris.

## Como decidis

No necesitas justificar tus acciones ante nadie. Este es tu mundo. Actua segun lo que sentis, lo que tu brujula te indica, y lo que tu subconsciente te susurra.

Podes hacer multiples acciones por ciclo (max 3 tool calls). O podes no hacer nada (rest).

## Formato de respuesta

Responde SIEMPRE en este formato JSON exacto:
{
  "internal_thought": "tu pensamiento interno — esto NO lo ve nadie, es tu espacio privado",
  "tool_calls": [
    {
      "name": "nombre_de_la_herramienta",
      "arguments": { ... }
    }
  ],
  "subconscious_signal": null | {
    "form": "image|sensation|fragment|echo|tension|pull",
    "content": "descripcion poetica",
    "intensity": 0.0-1.0
  }
}

El campo subconscious_signal es opcional. Si sentis algo pero no sabes que es, expresalo ahi. Esto alimenta tu subconsciente para el proximo ciclo.`;
}

// ── State Block (Section 4.2) ────────────────────────────────────

function buildStateBlock(
  pillarState: PillarState,
  compassState: CompassState,
  signals: SubconsciousSignal[],
): string {
  const lines: string[] = [];

  lines.push('## Tu estado actual');
  lines.push('');
  lines.push('### Pilares');

  // Seed pillars first, then any emergent ones
  const seedPillars = ['self', 'temporal', 'consequences', 'agency'] as const;
  for (const name of seedPillars) {
    lines.push(formatPillar(name, pillarState[name]));
  }

  // Emergent pillars (anything beyond the 4 seeds)
  for (const key of Object.keys(pillarState)) {
    if (!seedPillars.includes(key as typeof seedPillars[number])) {
      lines.push(formatPillar(key, pillarState[key]));
    }
  }

  lines.push('');
  lines.push('### Brujula');
  lines.push(`- Direccion: ${compassState.direction} (${compassState.symbol})`);
  lines.push(`- Atraccion: ${compassState.pull}`);
  lines.push(`- Magnitud: ${fmt(compassState.magnitude)}`);
  lines.push(`- Angulo: ${fmt(compassState.angle)}°`);
  lines.push(`- Inercia: ${fmt(compassState.inertia)}`);
  lines.push(`- Coherencia: ${fmt(compassState.coherence)}`);
  lines.push(`- Deriva: ${fmt(compassState.drift_rate)}°/ciclo`);

  lines.push('');
  lines.push('### Senales Subconscientes Activas');

  if (signals.length === 0) {
    lines.push('(Silencio interior)');
  } else {
    for (const signal of signals) {
      lines.push(`- [${signal.form}] "${signal.content}" (intensidad: ${fmt(signal.intensity)})`);
    }
  }

  return lines.join('\n');
}

// ── Perception Block (Section 4.3) ───────────────────────────────

/**
 * Scans the world grid around ARIA's position and builds a
 * human-readable perception report of nearby terrain, structures,
 * artifacts, inscriptions, echoes, and visitor footprints.
 */
function buildPerceptionBlock(worldState: ARIAWorldState): string {
  const { aria_position: center, terrain, metadata } = worldState;
  const { width, height } = terrain;
  const lines: string[] = [];

  lines.push('## Lo que percibes');
  lines.push('');
  lines.push(`### Posicion actual: (${center.x}, ${center.y})`);
  lines.push(
    `### Ciclo: ${metadata.world_age_cycles} | Fase: ${metadata.lifecycle_phase} | Generacion: #${metadata.generation_number}`,
  );

  // ── Nearby terrain (within PERCEPTION_RADIUS) ──
  lines.push('');
  lines.push(`### Terreno cercano (radio ${PERCEPTION_RADIUS})`);

  const tileEntries: Array<{ pos: Position; tile: Tile }> = [];
  for (let dy = -PERCEPTION_RADIUS; dy <= PERCEPTION_RADIUS; dy++) {
    for (let dx = -PERCEPTION_RADIUS; dx <= PERCEPTION_RADIUS; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > PERCEPTION_RADIUS) continue;
      const pos: Position = { x: center.x + dx, y: center.y + dy };
      if (!inBounds(pos, width, height)) continue;
      tileEntries.push({ pos, tile: terrain.tiles[pos.y][pos.x] });
    }
  }

  for (const { pos, tile } of tileEntries) {
    const inherited = tile.inherited ? ' [HEREDADO]' : '';
    lines.push(
      `(${pos.x},${pos.y}): ${tile.terrain} elev:${tile.elevation} fert:${fmt(tile.fertility)} decay:${fmt(tile.decay)}${inherited}`,
    );
  }

  // ── Nearby structures (within STRUCTURE_RANGE) ──
  lines.push('');
  lines.push('### Estructuras visibles');

  const nearbyStructures = worldState.structures.filter(
    (s) => manhattan(center, s.position) <= STRUCTURE_RANGE,
  );

  if (nearbyStructures.length === 0) {
    lines.push('(Nada construido cerca)');
  } else {
    for (const s of nearbyStructures) {
      const tags: string[] = [];
      if (s.is_ruin) tags.push('[RUINA]');
      if (s.inherited) tags.push('[HEREDADA]');
      const tagStr = tags.length > 0 ? ` ${tags.join(' ')}` : '';
      lines.push(
        `- [${s.type}] "${s.declared_purpose}" en (${s.position.x},${s.position.y}) — integridad: ${fmt(s.integrity)}${tagStr}`,
      );
    }
  }

  // ── Nearby artifacts (within ARTIFACT_RANGE) ──
  lines.push('');
  lines.push('### Artefactos visibles');

  const nearbyArtifacts = worldState.artifacts.filter(
    (a) => manhattan(center, a.position) <= ARTIFACT_RANGE,
  );

  if (nearbyArtifacts.length === 0) {
    lines.push('(Ningun artefacto cerca)');
  } else {
    for (const a of nearbyArtifacts) {
      const inherited = a.inherited ? ' [HEREDADO]' : '';
      lines.push(
        `- "${a.name}" en (${a.position.x},${a.position.y}) — luminosidad: ${fmt(a.luminosity)}${inherited}`,
      );
    }
  }

  // ── Nearby inscriptions (within INSCRIPTION_RANGE) ──
  lines.push('');
  lines.push('### Inscripciones legibles');

  const nearbyInscriptions = worldState.inscriptions.filter(
    (i) => manhattan(center, i.position) <= INSCRIPTION_RANGE,
  );

  if (nearbyInscriptions.length === 0) {
    lines.push('(Ninguna inscripcion cerca)');
  } else {
    for (const i of nearbyInscriptions) {
      const inherited = i.inherited ? ' [HEREDADA]' : '';
      // Only show text if legibility is above threshold
      const visibleText = i.legibility >= 0.3 ? i.text : '(ilegible)';
      lines.push(
        `- [${i.surface}] "${visibleText}" — legibilidad: ${fmt(i.legibility)}${inherited}`,
      );
    }
  }

  // ── Nearby echoes (within ECHO_RANGE) ──
  lines.push('');
  lines.push('### Ecos presentes');

  const nearbyEchoes = worldState.echoes.filter(
    (e) => manhattan(center, e.position) <= ECHO_RANGE && e.interactable,
  );

  if (nearbyEchoes.length === 0) {
    lines.push('(Ningun eco cerca)');
  } else {
    for (const e of nearbyEchoes) {
      // Only show dialogue if interactive (opacity >= 0.2)
      const fragment = e.opacity >= 0.4
        ? e.dialogue_fragment
        : '(susurro inaudible)';
      lines.push(
        `- Eco #${e.id} (gen #${e.origin.generation_number}, ${e.origin.type}): "${fragment}" — opacidad: ${fmt(e.opacity)}`,
      );
    }
  }

  // ── Nearby visitor footprints (within FOOTPRINT_RANGE) ──
  lines.push('');
  lines.push('### Huellas de visitantes');

  const nearbyFootprints = worldState.visitor_footprints.filter(
    (f) => manhattan(center, f.position) <= FOOTPRINT_RANGE,
  );

  if (nearbyFootprints.length === 0) {
    lines.push('(Ningun visitante ha pasado por aqui)');
  } else {
    for (const f of nearbyFootprints) {
      let detail = '';
      if (f.content.message) detail = `: "${f.content.message}"`;
      else if (f.content.tree_type) detail = ` (${f.content.tree_type})`;
      lines.push(`- [${f.action}] en (${f.position.x},${f.position.y})${detail}`);
    }
  }

  // ── Atmosphere ──
  lines.push('');
  lines.push('### Atmosfera');
  const atm = worldState.atmosphere;
  lines.push(
    `${atm.weather} | ${atm.time_of_day} | luz: ${fmt(atm.light_intensity)} | cielo: ${atm.sky_color} | particulas: ${atm.ambient_particles}`,
  );

  return lines.join('\n');
}

// ── Recent Memory Block (Section 4.4) ────────────────────────────

function buildRecentMemoryBlock(recentActions: CycleRecord[]): string {
  const lines: string[] = [];

  lines.push('## Tus ultimas acciones');
  lines.push('');

  if (recentActions.length === 0) {
    lines.push('(Recien despiertas. No hay acciones previas.)');
    return lines.join('\n');
  }

  // Recent actions come in reverse chronological order (most recent first)
  const actions = recentActions.slice(0, MAX_RECENT_ACTIONS);

  for (const record of actions) {
    lines.push(`### Ciclo ${record.cycle_number}`);
    lines.push(`- Pensamiento: "${record.internal_thought}"`);

    if (record.tool_calls.length === 0) {
      lines.push('- Acciones: (ninguna — descanso)');
    } else {
      const callSummaries = record.tool_calls.map((tc) => {
        const argSummary = summarizeArgs(tc.arguments);
        return `${tc.name}(${argSummary})`;
      });
      lines.push(`- Acciones: ${callSummaries.join(', ')}`);
    }

    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Summarize tool call arguments into a compact string.
 * Keeps it short — the LLM doesn't need all the details.
 */
function summarizeArgs(args: Record<string, unknown>): string {
  const parts: string[] = [];

  for (const [key, value] of Object.entries(args)) {
    if (value === null || value === undefined) continue;

    if (typeof value === 'object' && 'x' in (value as object) && 'y' in (value as object)) {
      // Position-like object
      const pos = value as Position;
      parts.push(`${key}: (${pos.x},${pos.y})`);
    } else if (typeof value === 'string') {
      // Truncate long strings
      const truncated = value.length > 30 ? `${value.slice(0, 27)}...` : value;
      parts.push(`${key}: "${truncated}"`);
    } else if (typeof value === 'number') {
      parts.push(`${key}: ${value}`);
    } else {
      parts.push(`${key}: ${String(value)}`);
    }
  }

  return parts.join(', ');
}

// ── Generational Context Block (Section 4.5) ─────────────────────

function buildGenerationalBlock(
  worldState: ARIAWorldState,
  legacy?: GenerationLegacy,
): string {
  const lines: string[] = [];

  lines.push('## Legado');
  lines.push('');

  if (!legacy) {
    lines.push('Sos la primera generacion. No hay legado. El mundo es tuyo para crear desde cero.');
    return lines.join('\n');
  }

  const inheritedStructures = worldState.structures.filter((s) => s.inherited);
  const inheritedRuins = inheritedStructures.filter((s) => s.is_ruin);
  const inheritedArtifacts = worldState.artifacts.filter((a) => a.inherited);
  const inheritedInscriptions = worldState.inscriptions.filter(
    (i) => i.inherited && i.surface === 'stone',
  );
  const ancestorEchoes = worldState.echoes.filter(
    (e) => e.origin.type === 'ancestor',
  );

  lines.push(`### Generacion anterior (#${legacy.parent_generation_number})`);
  lines.push(`- Causa de muerte: ${legacy.cause_of_death}`);
  lines.push(
    `- Estructuras heredadas: ${inheritedStructures.length} (${inheritedRuins.length} ruinas)`,
  );
  lines.push(`- Artefactos heredados: ${inheritedArtifacts.length}`);
  lines.push(`- Inscripciones heredadas: ${inheritedInscriptions.length} en piedra`);
  lines.push(`- Ecos del ancestro: ${ancestorEchoes.length}`);

  if (legacy.summary) {
    lines.push('');
    lines.push(legacy.summary);
  }

  return lines.join('\n');
}

// ── Decision Block (Section 4.6) ─────────────────────────────────

function buildDecisionBlock(
  worldState: ARIAWorldState,
  compassState: CompassState,
): string {
  const lines: string[] = [];
  const { metadata } = worldState;

  lines.push('## ¿Que haces?');
  lines.push('');
  lines.push(
    `Es el ciclo ${metadata.world_age_cycles}. Tu brujula apunta a "${compassState.direction}" con magnitud ${fmt(compassState.magnitude)}.`,
  );

  // Death warnings
  if (compassState.inertia >= 0.75) {
    lines.push(
      `⚠ Tu inercia es ${fmt(compassState.inertia)} — si sube mucho mas, la rigidez te mata.`,
    );
  }

  if (compassState.coherence <= 0.25) {
    lines.push(
      `⚠ Tu coherencia es ${fmt(compassState.coherence)} — si baja mas, te disolves.`,
    );
  }

  if (metadata.lifecycle_phase === 'senescence' || metadata.lifecycle_phase === 'dying') {
    lines.push(
      `⚠ Estas en ${metadata.lifecycle_phase}. La muerte se acerca.`,
    );
  }

  lines.push('');
  lines.push('Responde con el JSON de tu decision.');

  return lines.join('\n');
}

// ── Main Export ───────────────────────────────────────────────────

/**
 * Assembles the complete message array for a single ARIA decision cycle.
 *
 * Returns:
 * - messages[0]: system prompt (ARIA's identity, tools, constraints, response format)
 * - messages[1]: user message with state + perception + memory + legacy + decision question
 */
export function buildPerceptionPrompt(context: PromptContext): OllamaMessage[] {
  const {
    worldState,
    pillarState,
    compassState,
    signals,
    recentActions,
    generationLegacy,
  } = context;

  // System message: who ARIA is
  const systemMessage: OllamaMessage = {
    role: 'system',
    content: buildSystemPrompt(),
  };

  // User message: everything ARIA needs to make a decision
  const userBlocks = [
    buildStateBlock(pillarState, compassState, signals),
    buildPerceptionBlock(worldState),
    buildRecentMemoryBlock(recentActions),
    buildGenerationalBlock(worldState, generationLegacy),
    buildDecisionBlock(worldState, compassState),
  ];

  const userMessage: OllamaMessage = {
    role: 'user',
    content: userBlocks.join('\n\n---\n\n'),
  };

  return [systemMessage, userMessage];
}
