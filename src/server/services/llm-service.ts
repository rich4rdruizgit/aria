/**
 * ARIA — Multi-provider LLM service
 *
 * Supports Anthropic (Claude) and OpenAI-compatible APIs.
 * Provider is auto-detected from environment variables:
 *
 *   ANTHROPIC_API_KEY  → Anthropic provider (default)
 *   OPENAI_API_KEY     → OpenAI provider
 *   LLM_PROVIDER       → Force a specific provider: 'anthropic' | 'openai'
 *   LLM_BASE_URL       → Custom base URL for OpenAI-compatible APIs (Groq, Together, Ollama, etc.)
 *   LLM_MODEL          → Override default model name
 */

// ── Types ───────────────────────────────────────────────────────

type Provider = 'anthropic' | 'openai';

interface LLMConfig {
  maxTokens?: number;
  model?: string;
}

interface LLMMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ProviderAdapter {
  generateResponse(
    systemPrompt: string,
    messages: LLMMessage[],
    config?: LLMConfig,
  ): Promise<string>;
}

// ── Provider Detection ──────────────────────────────────────────

function detectProvider(): Provider {
  const explicit = process.env['LLM_PROVIDER']?.toLowerCase();
  if (explicit === 'anthropic' || explicit === 'openai') return explicit;

  if (process.env['ANTHROPIC_API_KEY']) return 'anthropic';
  if (process.env['OPENAI_API_KEY']) return 'openai';

  throw new Error(
    '[ARIA] No LLM API key found. Set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env',
  );
}

// ── Anthropic Adapter ───────────────────────────────────────────

function createAnthropicAdapter(): ProviderAdapter {
  // Dynamic import avoids crash if @anthropic-ai/sdk isn't needed
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Anthropic = require('@anthropic-ai/sdk').default;

  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    throw new Error('[ARIA] ANTHROPIC_API_KEY not set.');
  }

  const client = new Anthropic({ apiKey });
  const defaultModel = process.env['LLM_MODEL'] || 'claude-sonnet-4-20250514';

  return {
    async generateResponse(systemPrompt, messages, config) {
      const response = await client.messages.create({
        model: config?.model ?? defaultModel,
        max_tokens: config?.maxTokens ?? 2048,
        system: systemPrompt,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });

      const textBlock = response.content.find(
        (block: { type: string }) => block.type === 'text',
      );
      if (!textBlock || textBlock.type !== 'text') {
        throw new Error('[ARIA] LLM response contained no text content.');
      }
      return (textBlock as { type: 'text'; text: string }).text;
    },
  };
}

// ── OpenAI-Compatible Adapter ───────────────────────────────────

function createOpenAIAdapter(): ProviderAdapter {
  const apiKey = process.env['OPENAI_API_KEY'];
  if (!apiKey) {
    throw new Error('[ARIA] OPENAI_API_KEY not set.');
  }

  const baseUrl = process.env['LLM_BASE_URL'] || 'https://api.openai.com/v1';
  const defaultModel = process.env['LLM_MODEL'] || 'gpt-4o';

  return {
    async generateResponse(systemPrompt, messages, config) {
      const model = config?.model ?? defaultModel;
      const maxTokens = config?.maxTokens ?? 2048;

      const body = {
        model,
        max_tokens: maxTokens,
        messages: [
          { role: 'system' as const, content: systemPrompt },
          ...messages.map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
          })),
        ],
      };

      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(
          `[ARIA] OpenAI API error (${response.status}): ${error}`,
        );
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
      };

      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        throw new Error('[ARIA] OpenAI response contained no content.');
      }

      // Strip reasoning prefixes from thinking models (Qwen 3.5, DeepSeek, etc.)
      // Case 1: <think>...</think> XML tags
      let content = rawContent.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
      // Case 2: "Thinking Process:" or similar plain-text reasoning before the actual response
      // Look for the last paragraph that starts a real response (not reasoning)
      if (content.startsWith('Thinking Process') || content.startsWith('Okay, let me') || content.startsWith('Let me ')) {
        // Find where the actual ARIA response starts — after the reasoning block
        // ARIA responses typically start with a Spanish sentence or a poetic line
        const lines = content.split('\n');
        let responseStart = -1;
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          // Skip empty lines and lines that look like reasoning (numbered lists, bullet points, analysis)
          if (!line) continue;
          if (/^(\d+\.|[-*]|\*\*|Wait|Okay|Let me|Looking|Ah,|Actually|Hmm|So[,:]|Now|The user|I need|My |This|But |However|Given|Since|From|In |For )/i.test(line)) continue;
          // This line looks like actual content
          responseStart = i;
          break;
        }
        if (responseStart > 0) {
          content = lines.slice(responseStart).join('\n').trim();
        }
      }
      return content || rawContent;
    },
  };
}

// ── Singleton Adapter ───────────────────────────────────────────

let adapter: ProviderAdapter | null = null;
let activeProvider: Provider | null = null;

function getAdapter(): ProviderAdapter {
  if (!adapter) {
    activeProvider = detectProvider();
    adapter =
      activeProvider === 'anthropic'
        ? createAnthropicAdapter()
        : createOpenAIAdapter();

    console.log(`[ARIA] LLM provider: ${activeProvider}`);
    if (activeProvider === 'openai' && process.env['LLM_BASE_URL']) {
      console.log(`[ARIA] LLM base URL: ${process.env['LLM_BASE_URL']}`);
    }
    if (process.env['LLM_MODEL']) {
      console.log(`[ARIA] LLM model override: ${process.env['LLM_MODEL']}`);
    }
  }
  return adapter;
}

// ── Public API ──────────────────────────────────────────────────

/**
 * Generate a response from the configured LLM provider.
 *
 * @param systemPrompt - The system prompt defining ARIA's personality/behavior
 * @param messages - Conversation history
 * @param config - Optional model and token configuration
 * @returns The assistant's text response
 */
export async function generateResponse(
  systemPrompt: string,
  messages: LLMMessage[],
  config?: LLMConfig,
): Promise<string> {
  return getAdapter().generateResponse(systemPrompt, messages, config);
}

/** Returns the active provider name, or null if not yet initialized. */
export function getActiveProvider(): Provider | null {
  return activeProvider;
}

/** Reset the adapter (useful for testing). */
export function resetAdapter(): void {
  adapter = null;
  activeProvider = null;
}

export type { LLMConfig, LLMMessage, Provider };
