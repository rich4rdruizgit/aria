/**
 * ARIA World Builder — Browser UI Application
 *
 * Self-contained UI that mounts into a container element.
 * Creates all DOM elements (canvas, panels, buttons), wires up
 * the WorldOrchestrator and WorldRenderer, and manages the
 * render loop + event subscriptions.
 *
 * No React, no framework — just DOM manipulation and Canvas.
 */

import { WorldOrchestrator, type WorldEvent, type WorldOrchestratorConfig } from '../services/world-orchestrator';
import { WorldRenderer, type CameraState } from '../renderer/world-renderer';
import type { ARIAWorldState, ARIACycleResponse } from '../types/world.types';
import { useCompassStore } from '@/features/consciousness/stores/compass-store';

// ── Public Interface ────────────────────────────────────────────

export interface WorldBuilderApp {
  start(): Promise<void>;
  destroy(): void;
}

export interface WorldBuilderMountOptions {
  orchestratorConfig?: WorldOrchestratorConfig;
}

// ── Activity Log Entry ──────────────────────────────────────────

interface LogEntry {
  cycle: number;
  tool: string;
  thought: string;
  timestamp: Date;
}

// ── Speed Presets ───────────────────────────────────────────────

const SPEED_PRESETS: Record<string, number> = {
  slow: 60_000,
  normal: 45_000,
  fast: 30_000,
};

// ── Constants ───────────────────────────────────────────────────

const MAX_LOG_ENTRIES = 50;
const PILLAR_COLORS: Record<string, string> = {
  self: '#00BCD4',
  temporal: '#9C27B0',
  consequences: '#FFC107',
  agency: '#4CAF50',
};
const ACCENT = '#00FFD4';

// ── Mount Function ──────────────────────────────────────────────

export function mountWorldBuilder(
  container: HTMLElement,
  options: WorldBuilderMountOptions = {},
): WorldBuilderApp {
  // ── State ───────────────────────────────────────────────────
  let orchestrator: WorldOrchestrator | null = null;
  let renderer: WorldRenderer | null = null;
  let camera: CameraState = { x: 0, y: 0, zoom: 1 };
  let worldState: ARIAWorldState | null = null;
  let rafId: number | null = null;
  let unsubscribe: (() => void) | null = null;
  let compassUnsub: (() => void) | null = null;
  let destroyed = false;

  const logEntries: LogEntry[] = [];

  // ── DOM References ──────────────────────────────────────────
  let canvas: HTMLCanvasElement;
  let statusPanel: HTMLElement;
  let controlsPanel: HTMLElement;
  let logPanel: HTMLElement;
  let visitorPanel: HTMLElement;

  // Status elements
  let connectionDot: HTMLElement;
  let connectionLabel: HTMLElement;
  let generationValue: HTMLElement;
  let ageValue: HTMLElement;
  let phaseValue: HTMLElement;
  let pillarBars: Record<string, HTMLElement> = {};
  let pillarLabels: Record<string, HTMLElement> = {};
  let compassDirection: HTMLElement;
  let compassMagnitude: HTMLElement;
  let compassAngle: HTMLElement;
  let weatherValue: HTMLElement;
  let timeValue: HTMLElement;
  let lastActionValue: HTMLElement;

  // Control elements
  let heartbeatBtn: HTMLElement;
  let cycleBtn: HTMLElement;
  let seedInput: HTMLInputElement;
  let newWorldBtn: HTMLElement;
  let speedSelect: HTMLSelectElement;

  // Log elements
  let logList: HTMLElement;

  // Visitor elements
  let messageInput: HTMLInputElement;

  // ── Build DOM ───────────────────────────────────────────────

  function buildUI(): void {
    container.innerHTML = '';
    container.style.cssText = `
      position: relative;
      width: 100%;
      height: 100vh;
      background: #0a0a0a;
      color: #e0e0e0;
      font-family: 'JetBrains Mono', 'Fira Code', monospace;
      font-size: 12px;
      overflow: hidden;
      display: grid;
      grid-template-columns: 260px 1fr;
      grid-template-rows: 1fr 180px;
    `;

    injectStyles();

    // ── Left Sidebar ────────────────────────────────────────
    const sidebar = el('div', {
      style: `
        grid-row: 1 / 3;
        display: flex;
        flex-direction: column;
        gap: 1px;
        overflow-y: auto;
        border-right: 1px solid rgba(255,255,255,0.06);
      `,
    });

    statusPanel = buildStatusPanel();
    controlsPanel = buildControlsPanel();
    visitorPanel = buildVisitorPanel();

    sidebar.appendChild(statusPanel);
    sidebar.appendChild(controlsPanel);
    sidebar.appendChild(visitorPanel);

    // ── Canvas Area ─────────────────────────────────────────
    const canvasWrap = el('div', {
      style: `
        position: relative;
        overflow: hidden;
        background: #0a0a0a;
      `,
    });

    canvas = document.createElement('canvas');
    canvas.style.cssText = 'display: block; width: 100%; height: 100%;';
    canvasWrap.appendChild(canvas);

    // ── Log Panel ───────────────────────────────────────────
    logPanel = buildLogPanel();

    container.appendChild(sidebar);
    container.appendChild(canvasWrap);
    container.appendChild(logPanel);
  }

  // ── Status Panel ──────────────────────────────────────────

  function buildStatusPanel(): HTMLElement {
    const panel = makePanel('STATUS');

    // Connection
    const connRow = row();
    connectionDot = el('span', {
      style: `
        display: inline-block;
        width: 8px; height: 8px;
        border-radius: 50%;
        background: #f44336;
        margin-right: 6px;
      `,
    });
    connectionLabel = el('span', { textContent: 'Disconnected' });
    connRow.appendChild(connectionDot);
    connRow.appendChild(connectionLabel);
    panel.appendChild(connRow);

    // Generation
    panel.appendChild(labelValue('Generation', () => {
      generationValue = el('span', { textContent: '—' });
      return generationValue;
    }));

    // Age
    panel.appendChild(labelValue('Age (cycles)', () => {
      ageValue = el('span', { textContent: '0' });
      return ageValue;
    }));

    // Phase
    panel.appendChild(labelValue('Phase', () => {
      phaseValue = el('span', { textContent: '—', style: `color: ${ACCENT};` });
      return phaseValue;
    }));

    // Separator
    panel.appendChild(separator());

    // Pillar bars
    const pillarHeader = el('div', {
      textContent: 'PILLARS',
      style: 'color: #888; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;',
    });
    panel.appendChild(pillarHeader);

    for (const pillar of ['self', 'temporal', 'consequences', 'agency'] as const) {
      const barRow = el('div', { style: 'margin-bottom: 4px;' });
      const labelRow = el('div', {
        style: 'display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 1px;',
      });
      const label = el('span', {
        textContent: pillar,
        style: 'font-size: 10px; color: #999; text-transform: capitalize;',
      });
      const pctLabel = el('span', {
        textContent: '5%',
        style: 'font-size: 10px; color: #666; font-family: monospace;',
      });
      labelRow.appendChild(label);
      labelRow.appendChild(pctLabel);
      const track = el('div', {
        style: `
          width: 100%;
          height: 6px;
          background: rgba(255,255,255,0.05);
          border-radius: 3px;
          overflow: hidden;
        `,
      });
      const fill = el('div', {
        style: `
          width: 5%;
          height: 100%;
          background: ${PILLAR_COLORS[pillar]};
          border-radius: 3px;
          transition: width 0.4s ease;
        `,
      });
      track.appendChild(fill);
      barRow.appendChild(labelRow);
      barRow.appendChild(track);
      panel.appendChild(barRow);
      pillarBars[pillar] = fill;
      pillarLabels[pillar] = pctLabel;
    }

    // Separator
    panel.appendChild(separator());

    // Compass
    const compassHeader = el('div', {
      textContent: 'COMPASS',
      style: 'color: #888; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;',
    });
    panel.appendChild(compassHeader);

    panel.appendChild(labelValue('Direction', () => {
      compassDirection = el('span', { textContent: 'unoriented' });
      return compassDirection;
    }));

    panel.appendChild(labelValue('Magnitude', () => {
      compassMagnitude = el('span', { textContent: '0.50' });
      return compassMagnitude;
    }));

    panel.appendChild(labelValue('Angle', () => {
      compassAngle = el('span', { textContent: '0' });
      return compassAngle;
    }));

    // Separator
    panel.appendChild(separator());

    // Weather + Time
    panel.appendChild(labelValue('Weather', () => {
      weatherValue = el('span', { textContent: '—' });
      return weatherValue;
    }));

    panel.appendChild(labelValue('Time', () => {
      timeValue = el('span', { textContent: '—' });
      return timeValue;
    }));

    // Separator
    panel.appendChild(separator());

    // Last action
    panel.appendChild(labelValue('Last Action', () => {
      lastActionValue = el('span', { textContent: '—', style: `color: ${ACCENT};` });
      return lastActionValue;
    }));

    return panel;
  }

  // ── Controls Panel ────────────────────────────────────────

  function buildControlsPanel(): HTMLElement {
    const panel = makePanel('CONTROLS');

    // Heartbeat toggle
    heartbeatBtn = makeButton('Start Heartbeat', () => toggleHeartbeat());
    panel.appendChild(heartbeatBtn);

    // Manual cycle
    cycleBtn = makeButton('Trigger Cycle', () => triggerManualCycle());
    panel.appendChild(cycleBtn);

    // Separator
    panel.appendChild(separator());

    // New World with seed
    const seedRow = el('div', { style: 'display: flex; gap: 6px; align-items: center;' });
    seedInput = document.createElement('input');
    seedInput.type = 'text';
    seedInput.placeholder = 'seed (optional)';
    seedInput.style.cssText = `
      flex: 1;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.1);
      color: #e0e0e0;
      padding: 4px 8px;
      font-family: inherit;
      font-size: 11px;
      border-radius: 3px;
      outline: none;
    `;
    seedRow.appendChild(seedInput);
    panel.appendChild(seedRow);

    newWorldBtn = makeButton('New World', () => createNewWorld());
    panel.appendChild(newWorldBtn);

    // Separator
    panel.appendChild(separator());

    // Speed selector
    const speedRow = el('div', { style: 'display: flex; gap: 6px; align-items: center;' });
    const speedLabel = el('span', { textContent: 'Speed:', style: 'color: #999; font-size: 11px;' });
    speedSelect = document.createElement('select');
    speedSelect.style.cssText = `
      flex: 1;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.1);
      color: #e0e0e0;
      padding: 4px;
      font-family: inherit;
      font-size: 11px;
      border-radius: 3px;
      outline: none;
    `;
    for (const [label, _ms] of Object.entries(SPEED_PRESETS)) {
      const opt = document.createElement('option');
      opt.value = label;
      opt.textContent = label;
      if (label === 'normal') opt.selected = true;
      speedSelect.appendChild(opt);
    }
    speedSelect.addEventListener('change', () => updateSpeed());
    speedRow.appendChild(speedLabel);
    speedRow.appendChild(speedSelect);
    panel.appendChild(speedRow);

    return panel;
  }

  // ── Visitor Panel ─────────────────────────────────────────

  function buildVisitorPanel(): HTMLElement {
    const panel = makePanel('VISITOR ACTIONS');

    panel.appendChild(makeButton('Plant Tree', () => visitAction('plant_tree')));

    const msgRow = el('div', { style: 'display: flex; gap: 6px; align-items: center;' });
    messageInput = document.createElement('input');
    messageInput.type = 'text';
    messageInput.placeholder = 'message...';
    messageInput.style.cssText = `
      flex: 1;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.1);
      color: #e0e0e0;
      padding: 4px 8px;
      font-family: inherit;
      font-size: 11px;
      border-radius: 3px;
      outline: none;
    `;
    msgRow.appendChild(messageInput);
    panel.appendChild(msgRow);

    panel.appendChild(makeButton('Leave Message', () => visitAction('leave_message', messageInput.value)));
    panel.appendChild(makeButton('Build Cairn', () => visitAction('build_cairn')));

    return panel;
  }

  // ── Log Panel ─────────────────────────────────────────────

  function buildLogPanel(): HTMLElement {
    const panel = el('div', {
      style: `
        background: rgba(20, 20, 20, 0.95);
        border-top: 1px solid rgba(255,255,255,0.06);
        overflow: hidden;
        display: flex;
        flex-direction: column;
      `,
    });

    const header = el('div', {
      textContent: 'ACTIVITY LOG',
      style: `
        padding: 8px 12px;
        font-size: 10px;
        color: #888;
        text-transform: uppercase;
        letter-spacing: 1px;
        border-bottom: 1px solid rgba(255,255,255,0.04);
        flex-shrink: 0;
      `,
    });

    logList = el('div', {
      style: `
        flex: 1;
        overflow-y: auto;
        padding: 4px 0;
      `,
    });

    panel.appendChild(header);
    panel.appendChild(logList);
    return panel;
  }

  // ── Styles ────────────────────────────────────────────────

  function injectStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
      .wb-btn {
        display: block;
        width: 100%;
        padding: 6px 12px;
        background: transparent;
        border: 1px solid rgba(255,255,255,0.12);
        color: #e0e0e0;
        font-family: 'JetBrains Mono', 'Fira Code', monospace;
        font-size: 11px;
        border-radius: 3px;
        cursor: pointer;
        transition: border-color 0.2s, box-shadow 0.2s, color 0.2s;
        text-align: center;
      }
      .wb-btn:hover {
        border-color: ${ACCENT};
        color: ${ACCENT};
        box-shadow: 0 0 8px rgba(0, 255, 212, 0.15);
      }
      .wb-btn:active {
        background: rgba(0, 255, 212, 0.05);
      }
      .wb-btn.active {
        border-color: #f44336;
        color: #f44336;
      }
      .wb-btn.active:hover {
        box-shadow: 0 0 8px rgba(244, 67, 54, 0.15);
      }
      .wb-log-entry {
        padding: 3px 12px;
        font-size: 10px;
        line-height: 1.4;
        border-bottom: 1px solid rgba(255,255,255,0.02);
      }
      .wb-log-entry:hover {
        background: rgba(255,255,255,0.02);
      }
      .wb-log-cycle {
        color: ${ACCENT};
        margin-right: 6px;
      }
      .wb-log-tool {
        color: #FFC107;
        margin-right: 6px;
      }
      .wb-log-thought {
        color: #999;
      }
      .wb-log-time {
        color: #555;
        float: right;
      }
      /* Scrollbar */
      ::-webkit-scrollbar {
        width: 4px;
      }
      ::-webkit-scrollbar-track {
        background: transparent;
      }
      ::-webkit-scrollbar-thumb {
        background: rgba(255,255,255,0.1);
        border-radius: 2px;
      }
    `;
    container.appendChild(style);
  }

  // ── DOM Helpers ───────────────────────────────────────────

  function el(tag: string, attrs: Record<string, string> = {}): HTMLElement {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'textContent') {
        node.textContent = v;
      } else if (k === 'style') {
        node.style.cssText = v;
      } else {
        node.setAttribute(k, v);
      }
    }
    return node;
  }

  function row(): HTMLElement {
    return el('div', { style: 'display: flex; align-items: center; margin-bottom: 4px;' });
  }

  function separator(): HTMLElement {
    return el('div', { style: 'height: 1px; background: rgba(255,255,255,0.04); margin: 8px 0;' });
  }

  function makePanel(title: string): HTMLElement {
    const panel = el('div', {
      style: `
        background: rgba(20, 20, 20, 0.9);
        padding: 12px;
        border-bottom: 1px solid rgba(255,255,255,0.04);
      `,
    });
    const header = el('div', {
      textContent: title,
      style: `
        font-size: 10px;
        color: #888;
        text-transform: uppercase;
        letter-spacing: 1px;
        margin-bottom: 10px;
      `,
    });
    panel.appendChild(header);
    return panel;
  }

  function makeButton(text: string, onClick: () => void): HTMLElement {
    const btn = el('button', { textContent: text });
    btn.className = 'wb-btn';
    btn.style.marginBottom = '6px';
    btn.addEventListener('click', onClick);
    return btn;
  }

  function labelValue(label: string, createValue: () => HTMLElement): HTMLElement {
    const wrapper = el('div', {
      style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;',
    });
    const lbl = el('span', { textContent: label, style: 'color: #777; font-size: 11px;' });
    wrapper.appendChild(lbl);
    wrapper.appendChild(createValue());
    return wrapper;
  }

  // ── Compass Store Sync ────────────────────────────────────

  function syncFromCompassStore(): void {
    const { pillars, compass } = useCompassStore.getState();
    const snapshot: Record<string, number> = {};
    for (const [key, val] of Object.entries(pillars)) {
      if (typeof val === 'object' && val !== null && 'current' in val) {
        snapshot[key] = (val as { current: number }).current;
      }
    }
    updatePillarBars(snapshot);
    updateCompass(compass.direction, compass.magnitude, compass.angle);
  }

  // ── Orchestrator Wiring ───────────────────────────────────

  function handleEvent(event: WorldEvent): void {
    switch (event.type) {
      case 'world_created':
      case 'world_loaded':
        worldState = event.state;
        if (renderer) {
          camera = renderer.centerOn(event.state.aria_position);
        }
        updateStatusFromState(event.state);
        break;

      case 'cycle_complete':
        worldState = event.newState;
        updateStatusFromState(event.newState);
        addLogEntries(event.cycle, event.response);
        updateLastAction(event.response);
        break;

      case 'cycle_error':
        addErrorLog(event.cycle, event.error);
        break;

      case 'connection_lost':
        setConnectionStatus(false);
        break;

      case 'connection_restored':
        setConnectionStatus(true);
        break;

      case 'aria_died':
        addDeathLog(event.generation, event.cause);
        break;

      case 'heartbeat_paused':
        heartbeatBtn.textContent = 'Start Heartbeat';
        heartbeatBtn.classList.remove('active');
        break;
    }
  }

  // ── UI Update Functions ───────────────────────────────────

  function setConnectionStatus(connected: boolean): void {
    connectionDot.style.background = connected ? '#4CAF50' : '#f44336';
    connectionLabel.textContent = connected ? 'Connected' : 'Disconnected';
  }

  function updateStatusFromState(state: ARIAWorldState): void {
    const { metadata, atmosphere } = state;

    generationValue.textContent = `#${metadata.generation_number}`;
    ageValue.textContent = String(metadata.world_age_cycles);
    phaseValue.textContent = metadata.lifecycle_phase;

    weatherValue.textContent = atmosphere.weather.replace('_', ' ');
    timeValue.textContent = atmosphere.time_of_day.replace('_', ' ');
  }

  function updatePillarBars(snapshot: Record<string, number>): void {
    for (const [pillar, value] of Object.entries(snapshot)) {
      const bar = pillarBars[pillar];
      if (bar) {
        const pct = Math.round(value * 100);
        bar.style.width = `${pct}%`;
      }
      const lbl = pillarLabels[pillar];
      if (lbl) {
        lbl.textContent = `${Math.round(value * 100)}%`;
      }
    }
  }

  function updateCompass(direction: string, magnitude: number, angle: number): void {
    compassDirection.textContent = direction;
    compassMagnitude.textContent = magnitude.toFixed(2);
    compassAngle.textContent = `${Math.round(angle)}deg`;
  }

  function updateLastAction(response: ARIACycleResponse): void {
    if (response.tool_calls.length > 0) {
      const last = response.tool_calls[response.tool_calls.length - 1];
      lastActionValue.textContent = last.name.replace('_', ' ');
    }
  }

  function addLogEntries(cycle: number, response: ARIACycleResponse): void {
    for (const toolCall of response.tool_calls) {
      const entry: LogEntry = {
        cycle,
        tool: toolCall.name,
        thought: response.internal_thought.slice(0, 80),
        timestamp: new Date(),
      };
      logEntries.unshift(entry);
    }

    // Trim
    while (logEntries.length > MAX_LOG_ENTRIES) {
      logEntries.pop();
    }

    renderLog();
  }

  function addErrorLog(cycle: number, error: Error): void {
    logEntries.unshift({
      cycle,
      tool: 'ERROR',
      thought: error.message.slice(0, 80),
      timestamp: new Date(),
    });
    while (logEntries.length > MAX_LOG_ENTRIES) logEntries.pop();
    renderLog();
  }

  function addDeathLog(generation: number, cause: string): void {
    logEntries.unshift({
      cycle: -1,
      tool: 'DEATH',
      thought: `Generation #${generation} died: ${cause}`,
      timestamp: new Date(),
    });
    while (logEntries.length > MAX_LOG_ENTRIES) logEntries.pop();
    renderLog();
  }

  function renderLog(): void {
    logList.innerHTML = '';
    for (const entry of logEntries) {
      const row = el('div');
      row.className = 'wb-log-entry';

      const time = entry.timestamp.toLocaleTimeString('en-US', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      row.innerHTML = `
        <span class="wb-log-time">${time}</span>
        <span class="wb-log-cycle">#${entry.cycle === -1 ? '--' : entry.cycle}</span>
        <span class="wb-log-tool">${entry.tool}</span>
        <span class="wb-log-thought">${escapeHtml(entry.thought)}</span>
      `;
      logList.appendChild(row);
    }
  }

  function escapeHtml(str: string): string {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ── Control Handlers ──────────────────────────────────────

  async function toggleHeartbeat(): Promise<void> {
    if (!orchestrator || !orchestrator.isInitialized()) return;

    if (orchestrator.isRunning()) {
      orchestrator.stop();
      heartbeatBtn.textContent = 'Start Heartbeat';
      heartbeatBtn.classList.remove('active');
    } else {
      await orchestrator.start();
      heartbeatBtn.textContent = 'Stop Heartbeat';
      heartbeatBtn.classList.add('active');
    }
  }

  async function triggerManualCycle(): Promise<void> {
    if (!orchestrator) return;
    cycleBtn.textContent = 'Running...';
    try {
      await orchestrator.triggerCycle();
    } catch (e) {
      console.error('[WorldBuilderApp] Manual cycle failed:', e);
    } finally {
      cycleBtn.textContent = 'Trigger Cycle';
    }
  }

  async function createNewWorld(): Promise<void> {
    if (!orchestrator) return;
    const seedStr = seedInput.value.trim();
    const seed = seedStr ? parseInt(seedStr, 10) : undefined;
    const validSeed = seed !== undefined && !isNaN(seed) ? seed : undefined;

    newWorldBtn.textContent = 'Creating...';
    try {
      await orchestrator.createNewWorld(validSeed);
      seedInput.value = '';
      logEntries.length = 0;
      renderLog();
    } catch (e) {
      console.error('[WorldBuilderApp] Create world failed:', e);
    } finally {
      (newWorldBtn as HTMLButtonElement).textContent = 'New World';
    }
  }

  function updateSpeed(): void {
    // Speed changes would require recreating the heartbeat or
    // exposing a setInterval on the orchestrator. For now we log it.
    const ms = SPEED_PRESETS[speedSelect.value];
    console.log(`[WorldBuilderApp] Speed set to ${speedSelect.value} (${ms}ms)`);
    // TODO: orchestrator.setHeartbeatInterval(ms) when API is available
  }

  async function visitAction(action: string, message?: string): Promise<void> {
    if (!orchestrator || !worldState) return;

    // Place near ARIA's current position with small offset
    const pos = {
      x: worldState.aria_position.x + Math.floor(Math.random() * 3) - 1,
      y: worldState.aria_position.y + Math.floor(Math.random() * 3) - 1,
    };

    const content: Record<string, unknown> = {};
    if (action === 'leave_message' && message) {
      content.message = message;
      messageInput.value = '';
    }
    if (action === 'plant_tree') {
      const treeTypes = ['oak', 'willow', 'cherry', 'crystal_pine'] as const;
      content.tree_type = treeTypes[Math.floor(Math.random() * treeTypes.length)];
    }

    try {
      await orchestrator.visitWorld(action, pos, content);
    } catch (e) {
      console.error('[WorldBuilderApp] Visitor action failed:', e);
    }
  }

  // ── Render Loop ───────────────────────────────────────────

  function renderLoop(): void {
    if (destroyed) return;

    if (renderer && worldState) {
      renderer.render(worldState, camera, performance.now());
    }

    rafId = requestAnimationFrame(renderLoop);
  }

  // ── Canvas Sizing ─────────────────────────────────────────

  function resizeCanvas(): void {
    if (!renderer || !canvas) return;
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;

    renderer.resize(rect.width, rect.height);

    if (worldState) {
      camera = renderer.centerOn(worldState.aria_position);
    }
  }

  // ── App Lifecycle ─────────────────────────────────────────

  const app: WorldBuilderApp = {
    async start(): Promise<void> {
      if (destroyed) throw new Error('App has been destroyed.');

      // 1. Build DOM
      buildUI();

      // 2. Create renderer
      renderer = new WorldRenderer(canvas);

      // 3. Resize canvas to fill container
      resizeCanvas();

      // 4. Listen for window resize
      window.addEventListener('resize', resizeCanvas);

      // 5. Subscribe to compass store FIRST (before anything async)
      syncFromCompassStore();
      compassUnsub = useCompassStore.subscribe(syncFromCompassStore);

      // 6. Create orchestrator
      orchestrator = new WorldOrchestrator(options.orchestratorConfig);

      // 7. Subscribe to events
      unsubscribe = orchestrator.on(handleEvent);

      // 8. Initialize orchestrator (loads/creates world, checks Ollama)
      try {
        await orchestrator.init();
      } catch (err) {
        // Ignore if destroyed during async init (React Strict Mode double-mount)
        if (destroyed) return;
        console.error('[WorldBuilder] init failed:', err);
      }

      // Bail if destroyed during async init
      if (destroyed || !orchestrator) return;

      // 9. Update connection status (even if init partially failed)
      setConnectionStatus(orchestrator.isConnected());

      // 10. Start render loop
      renderLoop();
    },

    destroy(): void {
      destroyed = true;

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      window.removeEventListener('resize', resizeCanvas);

      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }

      if (compassUnsub) {
        compassUnsub();
        compassUnsub = null;
      }

      if (orchestrator) {
        orchestrator.destroy();
        orchestrator = null;
      }

      if (renderer) {
        renderer.destroy();
        renderer = null;
      }

      container.innerHTML = '';
    },
  };

  return app;
}
