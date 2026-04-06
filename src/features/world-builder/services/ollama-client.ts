/**
 * ARIA World Builder — Ollama Integration Layer
 *
 * Two responsibilities:
 *   1. OllamaWorldClient — sends chat requests to the local Ollama
 *      instance with ARIA's tool definitions, parses the response
 *      into a typed ARIACycleResponse.
 *   2. WorldHeartbeat — autonomous decision loop that drives ARIA's
 *      heartbeat cycle on a configurable interval with jitter.
 *
 * Runs in the BROWSER — uses fetch, not Node http.
 * No external dependencies.
 */

import type {
  ARIACycleResponse,
  SubconsciousSignal,
  WorldToolCall,
  WorldToolName,
} from '../types/world.types';
import { WORLD_BUILDER_TOOLS } from './tool-definitions';

// ── Valid tool names (for validation) ──────────────────────────

const VALID_TOOL_NAMES: ReadonlySet<WorldToolName> = new Set<WorldToolName>([
  'move_to',
  'observe',
  'place_structure',
  'modify_terrain',
  'create_artifact',
  'write_inscription',
  'set_atmosphere',
  'destroy',
  'rest',
  'interact_with_echo',
]);

// ── Error Types ───────────────────────────────────────────────

export type OllamaErrorKind =
  | 'connection_refused'
  | 'model_not_found'
  | 'timeout'
  | 'invalid_json'
  | 'invalid_tool_call'
  | 'rate_limited'
  | 'context_overflow'
  | 'unknown';

export class OllamaError extends Error {
  constructor(
    public readonly kind: OllamaErrorKind,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'OllamaError';
  }
}

// ── Ollama API Types ──────────────────────────────────────────

export interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OllamaToolCall {
  function: {
    name: string;
    arguments: string | Record<string, unknown>;
  };
}

interface OllamaChatResponse {
  message: {
    role: string;
    content: string;
    tool_calls?: OllamaToolCall[];
  };
}

// ── Configuration ─────────────────────────────────────────────

/** API format: 'ollama' for Ollama native, 'openai' for OpenAI-compatible, 'proxy' for backend proxy */
export type ApiFormat = 'ollama' | 'openai' | 'proxy';

export interface OllamaConfig {
  baseUrl: string;
  model: string;
  apiFormat: ApiFormat;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  maxRetries: number;
  retryDelayMs: number;
  maxToolCallsPerMinute: number;
  maxToolCallsPerCycle: number;
}

const DEFAULT_CONFIG: OllamaConfig = {
  baseUrl: '/api',
  model: 'qwen/qwen3.5-9b',
  apiFormat: 'proxy',
  temperature: 0.8,
  maxTokens: 2048,
  timeoutMs: 60_000,
  maxRetries: 2,
  retryDelayMs: 2_000,
  maxToolCallsPerMinute: 20,
  maxToolCallsPerCycle: 3,
};

// ── Rate Limiter ──────────────────────────────────────────────

class SlidingWindowRateLimiter {
  private timestamps: number[] = [];

  constructor(private readonly maxPerMinute: number) {}

  /** Returns true if under the rate limit, false otherwise. */
  tryAcquire(): boolean {
    const now = Date.now();
    const windowStart = now - 60_000;

    // Evict timestamps older than 1 minute
    this.timestamps = this.timestamps.filter((t) => t > windowStart);

    if (this.timestamps.length >= this.maxPerMinute) {
      return false;
    }

    this.timestamps.push(now);
    return true;
  }

  /** How many calls remain in the current minute window. */
  remaining(): number {
    const windowStart = Date.now() - 60_000;
    this.timestamps = this.timestamps.filter((t) => t > windowStart);
    return Math.max(0, this.maxPerMinute - this.timestamps.length);
  }

  reset(): void {
    this.timestamps = [];
  }
}

// ── Response Parser ───────────────────────────────────────────

/**
 * Validates a single tool call object.
 * Returns a clean WorldToolCall or null if invalid.
 */
function validateToolCall(raw: {
  name: unknown;
  arguments: unknown;
}): WorldToolCall | null {
  if (typeof raw.name !== 'string') return null;
  if (!VALID_TOOL_NAMES.has(raw.name as WorldToolName)) return null;

  const args =
    typeof raw.arguments === 'string'
      ? safeParse(raw.arguments)
      : raw.arguments;

  if (args === null || typeof args !== 'object') return null;

  return {
    name: raw.name as WorldToolName,
    arguments: args as Record<string, unknown>,
  };
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Parse a subconscious signal from raw data.
 * Lenient — returns null if data is malformed.
 */
function parseSignal(raw: unknown): SubconsciousSignal | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.form !== 'string') return null;
  if (typeof obj.content !== 'string') return null;
  if (typeof obj.intensity !== 'number') return null;

  return {
    form: obj.form as SubconsciousSignal['form'],
    content: obj.content,
    intensity: Math.max(0, Math.min(1, obj.intensity)),
  };
}

/**
 * Parse the Ollama response into a typed ARIACycleResponse.
 *
 * Handles three cases in priority order:
 *   1. Native tool_calls in the response (Ollama function calling)
 *   2. JSON object in the content field
 *   3. JSON inside a fenced code block in the content
 *   4. Fallback: treat content as internal_thought, force rest
 */
function parseResponse(response: OllamaChatResponse): ARIACycleResponse {
  // ── Case 1: Native tool_calls ──────────────────────────────
  if (response.message.tool_calls?.length) {
    const toolCalls: WorldToolCall[] = [];

    for (const tc of response.message.tool_calls) {
      const args =
        typeof tc.function.arguments === 'string'
          ? safeParse(tc.function.arguments)
          : tc.function.arguments;

      const validated = validateToolCall({
        name: tc.function.name,
        arguments: args ?? {},
      });

      if (validated) {
        toolCalls.push(validated);
      }
    }

    return {
      internal_thought: response.message.content || '',
      tool_calls: toolCalls.length > 0
        ? toolCalls
        : [{ name: 'rest', arguments: {} }],
      subconscious_signal: null,
    };
  }

  let content = response.message.content || '';

  // ── Case 1.5: Strip reasoning prefixes ─────────────────────
  // Qwen 3.5 uses <think>...</think> tags or "Thinking Process:" text
  let thinkingContent = '';

  const thinkTagMatch = content.match(/<think>([\s\S]*?)<\/think>\s*/);
  if (thinkTagMatch) {
    thinkingContent = thinkTagMatch[1].trim();
    content = content.slice(thinkTagMatch[0].length).trim();
  }

  // Also strip "Thinking Process:" style reasoning before JSON
  if (!thinkTagMatch) {
    const thinkTextMatch = content.match(/^((?:Thinking Process|Okay|Let me|I need|Analizando|Analyzing)[\s\S]*?)(\{[\s\S]*"tool_calls"[\s\S]*\})\s*$/);
    if (thinkTextMatch) {
      thinkingContent = thinkTextMatch[1].trim();
      content = thinkTextMatch[2].trim();
    }
  }

  // ── Case 2: Content is a JSON object ───────────────────────
  const directParsed = safeParse(content);
  if (directParsed && typeof directParsed === 'object') {
    const result = tryExtractCycleResponse(
      directParsed as Record<string, unknown>,
    );
    if (result) {
      // If internal_thought is empty, use the <think> content
      if (!result.internal_thought && thinkingContent) {
        result.internal_thought = thinkingContent;
      }
      return result;
    }
  }

  // ── Case 3: JSON inside a fenced code block ────────────────
  const jsonMatch = content.match(/```json?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    const blockParsed = safeParse(jsonMatch[1]);
    if (blockParsed && typeof blockParsed === 'object') {
      const result = tryExtractCycleResponse(
        blockParsed as Record<string, unknown>,
      );
      if (result) {
        if (!result.internal_thought && thinkingContent) {
          result.internal_thought = thinkingContent;
        }
        return result;
      }
    }
  }

  // ── Case 3.5: JSON embedded in plain text (no code blocks) ─
  // Some models output reasoning text THEN JSON without think tags
  const embeddedJson = content.match(/(\{[\s\S]*"tool_calls"[\s\S]*\})\s*$/);
  if (embeddedJson) {
    const embeddedParsed = safeParse(embeddedJson[1]);
    if (embeddedParsed && typeof embeddedParsed === 'object') {
      const result = tryExtractCycleResponse(
        embeddedParsed as Record<string, unknown>,
      );
      if (result) {
        // Capture the text before the JSON as thinking content
        const preText = content.slice(0, content.indexOf(embeddedJson[1])).trim();
        if (!result.internal_thought && preText) {
          result.internal_thought = preText;
        }
        return result;
      }
    }
  }

  // ── Case 4: Fallback — ARIA just thinks, forced rest ──────
  return {
    internal_thought: thinkingContent || content || '(no pude decidir)',
    tool_calls: [{ name: 'rest', arguments: {} }],
    subconscious_signal: null,
  };
}

/**
 * Try to extract a valid ARIACycleResponse from a parsed JSON object.
 * Returns null if the object doesn't have the expected shape.
 */
function tryExtractCycleResponse(
  obj: Record<string, unknown>,
): ARIACycleResponse | null {
  // Must have tool_calls array to be a valid structured response
  if (!Array.isArray(obj.tool_calls)) return null;

  const toolCalls: WorldToolCall[] = [];
  for (const tc of obj.tool_calls) {
    if (!tc || typeof tc !== 'object') continue;
    const validated = validateToolCall(
      tc as { name: unknown; arguments: unknown },
    );
    if (validated) toolCalls.push(validated);
  }

  return {
    internal_thought:
      typeof obj.internal_thought === 'string'
        ? obj.internal_thought
        : '',
    tool_calls: toolCalls.length > 0
      ? toolCalls
      : [{ name: 'rest', arguments: {} }],
    subconscious_signal: parseSignal(obj.subconscious_signal),
  };
}

// ── OllamaWorldClient ────────────────────────────────────────

export class OllamaWorldClient {
  private readonly config: OllamaConfig;
  private readonly rateLimiter: SlidingWindowRateLimiter;

  constructor(config?: Partial<OllamaConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.rateLimiter = new SlidingWindowRateLimiter(
      this.config.maxToolCallsPerMinute,
    );
  }

  /**
   * Send a chat request to Ollama and parse the response.
   *
   * Includes retry logic for transient failures.
   * Throws OllamaError on unrecoverable errors.
   */
  async chat(messages: OllamaMessage[]): Promise<ARIACycleResponse> {
    if (!this.rateLimiter.tryAcquire()) {
      throw new OllamaError(
        'rate_limited',
        `Rate limit exceeded (${this.config.maxToolCallsPerMinute} calls/min). ` +
          `${this.rateLimiter.remaining()} remaining.`,
      );
    }

    const isOpenAI = this.config.apiFormat === 'openai' || this.config.apiFormat === 'proxy';

    const body = isOpenAI
      ? {
          model: this.config.model,
          messages,
          tools: WORLD_BUILDER_TOOLS,
          temperature: this.config.temperature,
          max_tokens: this.config.maxTokens,
          top_p: 0.9,
        }
      : {
          model: this.config.model,
          messages,
          tools: WORLD_BUILDER_TOOLS,
          stream: false,
          options: {
            temperature: this.config.temperature,
            num_predict: this.config.maxTokens,
            top_p: 0.9,
          },
        };

    const chatUrl = this.config.apiFormat === 'proxy'
      ? `${this.config.baseUrl}/world/llm/chat`
      : isOpenAI
        ? `${this.config.baseUrl}/v1/chat/completions`
        : `${this.config.baseUrl}/api/chat`;

    let lastError: unknown;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      try {
        const response = await fetch(
          chatUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(this.config.timeoutMs),
          },
        );

        if (!response.ok) {
          const errorText = await response.text().catch(() => '(no body)');

          // Model not found — no point retrying
          if (response.status === 404 || errorText.includes('not found')) {
            throw new OllamaError(
              'model_not_found',
              `Model "${this.config.model}" not found. Run: ollama pull ${this.config.model}`,
            );
          }

          throw new OllamaError(
            'unknown',
            `Ollama returned ${response.status}: ${errorText.slice(0, 200)}`,
          );
        }

        const rawData = await response.json();

        // Normalize: OpenAI format uses choices[0].message, Ollama uses message directly
        const data: OllamaChatResponse = isOpenAI
          ? { message: rawData?.choices?.[0]?.message }
          : rawData as OllamaChatResponse;

        if (!data?.message) {
          throw new OllamaError(
            'invalid_json',
            'LLM response missing "message" field.',
          );
        }

        const parsed = parseResponse(data);

        // Enforce per-cycle tool call limit: truncate if over
        if (parsed.tool_calls.length > this.config.maxToolCallsPerCycle) {
          parsed.tool_calls = parsed.tool_calls.slice(
            0,
            this.config.maxToolCallsPerCycle,
          );
        }

        return parsed;
      } catch (error) {
        lastError = error;

        // Don't retry OllamaErrors that are non-transient
        if (error instanceof OllamaError) {
          if (
            error.kind === 'model_not_found' ||
            error.kind === 'rate_limited'
          ) {
            throw error;
          }
        }

        // Timeout
        if (
          error instanceof DOMException &&
          error.name === 'TimeoutError'
        ) {
          lastError = new OllamaError(
            'timeout',
            `Ollama request timed out after ${this.config.timeoutMs}ms.`,
            error,
          );
          // Allow retry for timeouts
        }

        // Connection refused
        if (
          error instanceof TypeError &&
          (error.message.includes('fetch') ||
            error.message.includes('Failed') ||
            error.message.includes('ECONNREFUSED') ||
            error.message.includes('NetworkError'))
        ) {
          lastError = new OllamaError(
            'connection_refused',
            'Cannot connect to Ollama. Is it running? (ollama serve)',
            error,
          );
        }

        // Wait before retry (skip on last attempt)
        if (attempt < this.config.maxRetries) {
          await delay(this.config.retryDelayMs);
        }
      }
    }

    // All retries exhausted
    if (lastError instanceof OllamaError) throw lastError;
    throw new OllamaError(
      'unknown',
      `Ollama request failed after ${this.config.maxRetries + 1} attempts.`,
      lastError,
    );
  }

  /** Check if the LLM server is reachable. */
  async ping(): Promise<boolean> {
    try {
      const url = this.config.apiFormat === 'proxy'
        ? `${this.config.baseUrl}/world/llm/models`
        : this.config.apiFormat === 'openai'
          ? `${this.config.baseUrl}/v1/models`
          : this.config.baseUrl;
      const response = await fetch(url, {
        signal: AbortSignal.timeout(5_000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /** Check if the configured model is available. */
  async isModelAvailable(): Promise<boolean> {
    try {
      if (this.config.apiFormat === 'openai' || this.config.apiFormat === 'proxy') {
        const modelsUrl = this.config.apiFormat === 'proxy'
          ? `${this.config.baseUrl}/world/llm/models`
          : `${this.config.baseUrl}/v1/models`;
        const response = await fetch(modelsUrl, {
          signal: AbortSignal.timeout(5_000),
        });
        if (!response.ok) return false;
        const data = (await response.json()) as {
          data?: Array<{ id: string }>;
        };
        if (!data.data) return false;
        return data.data.some((m) => m.id === this.config.model);
      }

      // Ollama format
      const response = await fetch(`${this.config.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) return false;
      const data = (await response.json()) as {
        models?: Array<{ name: string }>;
      };
      if (!data.models) return false;
      const modelBase = this.config.model.split(':')[0];
      return data.models.some(
        (m) =>
          m.name === this.config.model ||
          m.name.startsWith(`${modelBase}:`),
      );
    } catch {
      return false;
    }
  }

  /** Get the current config (read-only copy). */
  getConfig(): Readonly<OllamaConfig> {
    return { ...this.config };
  }

  /** Reset the rate limiter (useful for testing). */
  resetRateLimiter(): void {
    this.rateLimiter.reset();
  }
}

// ── Heartbeat Engine ──────────────────────────────────────────

export interface HeartbeatConfig {
  intervalMs: number;
  jitterMs: number;
  maxConsecutiveErrors: number;
  pauseOnError: boolean;
  restMultiplier: number;
  idleMultiplier: number;
  maxIntervalMs: number;
  minIntervalMs: number;
}

const DEFAULT_HEARTBEAT_CONFIG: HeartbeatConfig = {
  intervalMs: 45_000,
  jitterMs: 15_000,
  maxConsecutiveErrors: 5,
  pauseOnError: true,
  restMultiplier: 2.0,
  idleMultiplier: 3.0,
  maxIntervalMs: 180_000,
  minIntervalMs: 15_000,
};

export interface HeartbeatStats {
  totalCycles: number;
  successfulCycles: number;
  failedCycles: number;
  averageResponseMs: number;
  lastCycleAt: number | null;
  consecutiveErrors: number;
}

export type HeartbeatState = 'stopped' | 'running' | 'paused';

/** Multiplier hint for the next cycle interval. */
export type IntervalHint = 'normal' | 'rest' | 'idle';

/**
 * Callback invoked on each heartbeat cycle.
 * Must return an IntervalHint so the heartbeat can adjust the next interval.
 */
export type CycleCallback = (
  client: OllamaWorldClient,
) => Promise<IntervalHint>;

/**
 * Callback invoked when the heartbeat pauses itself due to
 * consecutive errors exceeding the threshold.
 */
export type ErrorPauseCallback = (
  consecutiveErrors: number,
  lastError: OllamaError | Error,
) => void;

export class WorldHeartbeat {
  private readonly config: HeartbeatConfig;
  private readonly client: OllamaWorldClient;

  private state: HeartbeatState = 'stopped';
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private consecutiveErrors = 0;
  private totalResponseMs = 0;
  private stats: HeartbeatStats = {
    totalCycles: 0,
    successfulCycles: 0,
    failedCycles: 0,
    averageResponseMs: 0,
    lastCycleAt: null,
    consecutiveErrors: 0,
  };

  private onCycle: CycleCallback | null = null;
  private onErrorPause: ErrorPauseCallback | null = null;
  private nextIntervalHint: IntervalHint = 'normal';

  constructor(
    client: OllamaWorldClient,
    config?: Partial<HeartbeatConfig>,
  ) {
    this.client = client;
    this.config = { ...DEFAULT_HEARTBEAT_CONFIG, ...config };
  }

  /**
   * Start the heartbeat loop.
   *
   * @param onCycle — called each tick. Receives the client so
   *   the caller can build prompts, call chat(), execute tools, etc.
   *   Returns an IntervalHint to adjust timing.
   * @param onErrorPause — optional, called when heartbeat pauses
   *   itself due to consecutive error threshold.
   */
  start(onCycle: CycleCallback, onErrorPause?: ErrorPauseCallback): void {
    if (this.state === 'running') return;

    this.onCycle = onCycle;
    this.onErrorPause = onErrorPause ?? null;
    this.state = 'running';
    this.consecutiveErrors = 0;
    this.scheduleNext();
  }

  /** Stop the heartbeat. Clears any pending timer. */
  stop(): void {
    this.state = 'stopped';
    this.clearTimer();
    this.onCycle = null;
    this.onErrorPause = null;
  }

  /** Pause the heartbeat (can be resumed). */
  pause(): void {
    if (this.state !== 'running') return;
    this.state = 'paused';
    this.clearTimer();
  }

  /** Resume a paused heartbeat. */
  resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.consecutiveErrors = 0;
    this.scheduleNext();
  }

  isRunning(): boolean {
    return this.state === 'running';
  }

  getState(): HeartbeatState {
    return this.state;
  }

  getStats(): Readonly<HeartbeatStats> {
    return {
      ...this.stats,
      consecutiveErrors: this.consecutiveErrors,
    };
  }

  // ── Private ────────────────────────────────────────────────

  private scheduleNext(): void {
    if (this.state !== 'running') return;

    const interval = this.computeInterval();
    this.timeoutId = setTimeout(() => this.tick(), interval);
  }

  private async tick(): Promise<void> {
    if (this.state !== 'running' || !this.onCycle) return;

    const startMs = Date.now();
    this.stats.totalCycles++;

    try {
      const hint = await this.onCycle(this.client);
      const elapsed = Date.now() - startMs;

      this.stats.successfulCycles++;
      this.stats.lastCycleAt = Date.now();
      this.totalResponseMs += elapsed;
      this.stats.averageResponseMs = Math.round(
        this.totalResponseMs / this.stats.successfulCycles,
      );

      this.consecutiveErrors = 0;
      this.nextIntervalHint = hint;
    } catch (error) {
      this.stats.failedCycles++;
      this.consecutiveErrors++;

      const ollamaError =
        error instanceof OllamaError
          ? error
          : new OllamaError(
              'unknown',
              error instanceof Error ? error.message : String(error),
              error,
            );

      console.error(
        `[ARIA Heartbeat] Cycle failed (${this.consecutiveErrors}/${this.config.maxConsecutiveErrors}):`,
        ollamaError.message,
      );

      // Auto-pause on too many consecutive errors
      if (
        this.config.pauseOnError &&
        this.consecutiveErrors >= this.config.maxConsecutiveErrors
      ) {
        this.state = 'paused';
        this.onErrorPause?.(this.consecutiveErrors, ollamaError);
        return;
      }
    }

    this.scheduleNext();
  }

  private computeInterval(): number {
    const { intervalMs, jitterMs, maxIntervalMs, minIntervalMs } =
      this.config;

    // Base interval with multiplier
    let base = intervalMs;
    if (this.nextIntervalHint === 'rest') {
      base = intervalMs * this.config.restMultiplier;
    } else if (this.nextIntervalHint === 'idle') {
      base = intervalMs * this.config.idleMultiplier;
    }

    // Apply jitter: ±jitterMs
    const jitter = (Math.random() * 2 - 1) * jitterMs;
    const computed = base + jitter;

    // Clamp to configured bounds
    return Math.max(minIntervalMs, Math.min(maxIntervalMs, Math.round(computed)));
  }

  private clearTimer(): void {
    if (this.timeoutId !== null) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }
}

// ── Utilities ─────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── Exports ───────────────────────────────────────────────────

export { parseResponse, validateToolCall, VALID_TOOL_NAMES };
export type { OllamaChatResponse, OllamaToolCall };
