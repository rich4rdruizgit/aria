/**
 * ARIA — User-Environment Bridge (Phase 3.3)
 *
 * Translates user behavior signals (messages, typing, focus)
 * into environmental conditions (weather, terrain, light).
 * The user IS the environment — their patterns shape ARIA's world.
 */

import type { Weather, Terrain, Light } from '@/features/environment/types/environment.types';

// ── Configuration ────────────────────────────────────────────────

/** Thresholds for behavior analysis */
const CONFIG = {
  /** Messages within this window (ms) count as "recent" */
  FREQUENCY_WINDOW_MS: 60_000,
  /** Messages per minute considered "high frequency" */
  HIGH_FREQUENCY_THRESHOLD: 3,
  /** Messages per minute considered "low frequency" */
  LOW_FREQUENCY_THRESHOLD: 0.5,
  /** Average message length (chars) considered "long" */
  LONG_MESSAGE_THRESHOLD: 120,
  /** Average message length (chars) considered "short" */
  SHORT_MESSAGE_THRESHOLD: 30,
  /** Silence duration (ms) before light goes dark */
  DARK_SILENCE_THRESHOLD_MS: 120_000,
  /** Silence duration (ms) before light dims */
  DIM_SILENCE_THRESHOLD_MS: 30_000,
  /** Max messages retained in history */
  MAX_HISTORY: 100,
  /** Keywords indicating pushback or criticism */
  STORMY_KEYWORDS: [
    'no', 'wrong', 'disagree', 'but', 'however', 'actually',
    'terrible', 'bad', 'hate', 'awful', 'stupid', 'useless',
    'frustrated', 'annoying', 'disappointed',
  ],
  /** Threshold ratio of stormy keywords to total words */
  STORMY_KEYWORD_RATIO: 0.1,
  /** Question mark density threshold for "curious" terrain */
  QUESTION_DENSITY_THRESHOLD: 0.3,
} as const;

// ── Types ────────────────────────────────────────────────────────

interface MessageRecord {
  timestamp: number;
  length: number;
  content: string;
}

export interface EnvironmentUpdate {
  weather?: Weather;
  terrain?: Terrain;
  light?: Light;
}

// ── Bridge ───────────────────────────────────────────────────────

export class UserEnvironmentBridge {
  private messageHistory: MessageRecord[] = [];
  private typingStartedAt: number | null = null;
  private lastActivityAt: number;
  private focused = true;
  private previousTopics: string[] = [];

  constructor(private readonly now: () => number = Date.now) {
    this.lastActivityAt = this.now();
  }

  // ── Public API ───────────────────────────────────────────────

  /** Call on every user message. Returns derived environment update. */
  onUserMessage(message: string): EnvironmentUpdate {
    const timestamp = this.now();

    this.messageHistory.push({
      timestamp,
      length: message.length,
      content: message,
    });

    // Trim history
    if (this.messageHistory.length > CONFIG.MAX_HISTORY) {
      this.messageHistory = this.messageHistory.slice(-CONFIG.MAX_HISTORY);
    }

    this.lastActivityAt = timestamp;
    this.trackTopicShift(message);

    return {
      weather: this.analyzeWeather(),
      terrain: this.analyzeTerrain(),
      light: this.analyzeLight(),
    };
  }

  /** Call when user starts typing */
  onTypingStart(): void {
    this.typingStartedAt = this.now();
    this.lastActivityAt = this.now();
  }

  /** Call when user stops typing */
  onTypingStop(): void {
    this.typingStartedAt = null;
    this.lastActivityAt = this.now();
  }

  /** Call when window/tab gains focus */
  onFocus(): void {
    this.focused = true;
    this.lastActivityAt = this.now();
  }

  /** Call when window/tab loses focus */
  onBlur(): void {
    this.focused = false;
  }

  // ── Analysis ─────────────────────────────────────────────────

  /**
   * Weather from message frequency + emotional tone.
   * - High frequency + long messages → warm
   * - Low frequency → cool
   * - Topic shifts → shifting
   * - Pushback/criticism → stormy
   */
  private analyzeWeather(): Weather {
    const recentMessages = this.getRecentMessages();

    // No recent messages → cool (conversation has gone cold)
    if (recentMessages.length === 0) return 'cool';

    // Check for stormy (criticism/pushback) first — it overrides frequency
    if (this.hasStormyTone(recentMessages)) return 'stormy';

    // Check for topic shifts → shifting
    if (this.hasRecentTopicShift()) return 'shifting';

    const frequency = this.getMessageFrequency(recentMessages);
    const avgLength = this.getAverageLength(recentMessages);

    // High frequency + long messages → warm
    if (
      frequency >= CONFIG.HIGH_FREQUENCY_THRESHOLD &&
      avgLength >= CONFIG.LONG_MESSAGE_THRESHOLD
    ) {
      return 'warm';
    }

    // Single brief message or very low frequency → cool
    if (recentMessages.length === 1 && avgLength <= CONFIG.SHORT_MESSAGE_THRESHOLD) {
      return 'cool';
    }

    // Low frequency → cool
    if (frequency <= CONFIG.LOW_FREQUENCY_THRESHOLD) return 'cool';

    return 'calm';
  }

  /**
   * Terrain from topic complexity + question patterns.
   * - Questions → curious
   * - Short responses → guarded
   * - Detailed exploration → open
   * - Contradictions/pushback → hostile
   */
  private analyzeTerrain(): Terrain {
    const recentMessages = this.getRecentMessages();

    if (recentMessages.length === 0) return 'unknown';

    // Contradictions → hostile
    if (this.hasStormyTone(recentMessages)) return 'hostile';

    const avgLength = this.getAverageLength(recentMessages);
    const questionDensity = this.getQuestionDensity(recentMessages);

    // High question density → curious
    if (questionDensity >= CONFIG.QUESTION_DENSITY_THRESHOLD) return 'curious';

    // Short terse responses → guarded
    if (avgLength <= CONFIG.SHORT_MESSAGE_THRESHOLD) return 'guarded';

    // Detailed exploration (long messages) → open
    if (avgLength >= CONFIG.LONG_MESSAGE_THRESHOLD) return 'open';

    return 'unknown';
  }

  /**
   * Light from engagement level.
   * - Long engaged messages → bright
   * - Brief responses → dim
   * - Silence/absence → dark
   */
  private analyzeLight(): Light {
    const timeSinceActivity = this.now() - this.lastActivityAt;

    // Long silence → dark
    if (timeSinceActivity >= CONFIG.DARK_SILENCE_THRESHOLD_MS) return 'dark';

    // Moderate silence → dim
    if (timeSinceActivity >= CONFIG.DIM_SILENCE_THRESHOLD_MS) return 'dim';

    // Not focused → dim
    if (!this.focused) return 'dim';

    const recentMessages = this.getRecentMessages();

    if (recentMessages.length === 0) return 'dim';

    const avgLength = this.getAverageLength(recentMessages);

    // Long engaged messages → bright
    if (avgLength >= CONFIG.LONG_MESSAGE_THRESHOLD) return 'bright';

    // Short responses → dim
    if (avgLength <= CONFIG.SHORT_MESSAGE_THRESHOLD) return 'dim';

    return 'bright';
  }

  // ── Helpers ──────────────────────────────────────────────────

  private getRecentMessages(): MessageRecord[] {
    const cutoff = this.now() - CONFIG.FREQUENCY_WINDOW_MS;
    return this.messageHistory.filter((m) => m.timestamp >= cutoff);
  }

  private getMessageFrequency(messages: MessageRecord[]): number {
    if (messages.length < 2) return messages.length;

    const timeSpanMs = messages[messages.length - 1].timestamp - messages[0].timestamp;
    if (timeSpanMs === 0) return messages.length;

    // Messages per minute
    return (messages.length / timeSpanMs) * 60_000;
  }

  private getAverageLength(messages: MessageRecord[]): number {
    if (messages.length === 0) return 0;
    const total = messages.reduce((sum, m) => sum + m.length, 0);
    return total / messages.length;
  }

  private hasStormyTone(messages: MessageRecord[]): boolean {
    if (messages.length === 0) return false;

    const allText = messages.map((m) => m.content.toLowerCase()).join(' ');
    const words = allText.split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) return false;

    const stormyCount = words.filter((word) =>
      CONFIG.STORMY_KEYWORDS.some((kw) => word.includes(kw)),
    ).length;

    return stormyCount / words.length >= CONFIG.STORMY_KEYWORD_RATIO;
  }

  private getQuestionDensity(messages: MessageRecord[]): number {
    if (messages.length === 0) return 0;
    const withQuestions = messages.filter((m) => m.content.includes('?'));
    return withQuestions.length / messages.length;
  }

  private trackTopicShift(message: string): void {
    // Simple topic tracking: extract significant words
    const words = message
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 4);

    const topicSignature = words.slice(0, 5).join(' ');
    this.previousTopics.push(topicSignature);

    // Keep last 10 topic signatures
    if (this.previousTopics.length > 10) {
      this.previousTopics = this.previousTopics.slice(-10);
    }
  }

  private hasRecentTopicShift(): boolean {
    if (this.previousTopics.length < 3) return false;

    const recent = this.previousTopics.slice(-2);
    const prior = this.previousTopics.slice(-4, -2);

    if (prior.length === 0) return false;

    // Check if recent topics share few words with prior topics
    const priorWords = new Set(prior.join(' ').split(/\s+/));
    const recentWords = recent.join(' ').split(/\s+/);

    if (priorWords.size === 0 || recentWords.length === 0) return false;

    const overlap = recentWords.filter((w) => priorWords.has(w)).length;
    return overlap / recentWords.length < 0.2;
  }
}
