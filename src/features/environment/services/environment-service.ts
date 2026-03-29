/**
 * ARIA — Environment Service (ENV-03)
 *
 * Calculates weather, terrain, and light from conversation patterns.
 * Emits 'environment:changed' on state changes.
 */

import type { Weather, Terrain, Light } from '@/features/environment/types/environment.types';
import { useEnvironmentStore } from '@/features/environment/stores/environment-store';

export interface ConversationMetrics {
  /** Average message length in chars (recent window) */
  avgMessageLength: number;
  /** Messages per minute */
  messageFrequency: number;
  /** Ratio of questions to statements */
  questionRatio: number;
  /** Ratio of negative/confrontational signals */
  tensionRatio: number;
  /** Number of topic changes in the window */
  topicShiftCount: number;
  /** Engagement signals: reactions, long responses, follow-ups */
  engagementScore: number;
}

/**
 * Derive weather from conversation metrics (ENV-03).
 *
 * Weather reflects the emotional "temperature" of the conversation:
 * - warm: high engagement, low tension
 * - calm: moderate, stable flow
 * - cool: low engagement, short responses
 * - shifting: frequent topic changes, unpredictable
 * - stormy: high tension, confrontational
 */
export function deriveWeather(metrics: ConversationMetrics): Weather {
  if (metrics.tensionRatio > 0.5) return 'stormy';
  if (metrics.topicShiftCount > 3) return 'shifting';
  if (metrics.engagementScore > 0.7 && metrics.tensionRatio < 0.2) return 'warm';
  if (metrics.engagementScore < 0.3) return 'cool';
  return 'calm';
}

/**
 * Derive terrain from conversation metrics (ENV-03).
 *
 * Terrain reflects the user's openness/receptiveness:
 * - open: high engagement, lots of questions, exploratory
 * - curious: high question ratio, moderate engagement
 * - guarded: short responses, low engagement
 * - hostile: high tension, confrontational
 * - unknown: insufficient data
 */
export function deriveTerrain(metrics: ConversationMetrics): Terrain {
  if (metrics.tensionRatio > 0.6) return 'hostile';
  if (metrics.avgMessageLength < 20 && metrics.engagementScore < 0.3) return 'guarded';
  if (metrics.questionRatio > 0.5 && metrics.engagementScore > 0.5) return 'curious';
  if (metrics.engagementScore > 0.7 && metrics.questionRatio > 0.3) return 'open';
  return 'unknown';
}

/**
 * Derive light from conversation metrics (ENV-03).
 *
 * Light reflects clarity and depth of discourse:
 * - bright: high engagement, long messages, deep conversation
 * - dim: moderate or unclear conversation
 * - dark: very low engagement, near-silence
 */
export function deriveLight(metrics: ConversationMetrics): Light {
  if (metrics.engagementScore > 0.7 && metrics.avgMessageLength > 100) return 'bright';
  if (metrics.engagementScore < 0.2) return 'dark';
  return 'dim';
}

export class EnvironmentService {
  /**
   * Update environment from conversation metrics.
   * Computes weather/terrain/light and applies them to the store.
   */
  updateFromMetrics(metrics: ConversationMetrics): void {
    const store = useEnvironmentStore.getState();

    const weather = deriveWeather(metrics);
    const terrain = deriveTerrain(metrics);
    const light = deriveLight(metrics);

    store.updateWeather(weather);
    store.updateTerrain(terrain);
    store.updateLight(light);
  }
}

export const environmentService = new EnvironmentService();
