/**
 * ARIA — Feature flags
 *
 * Simple env-based feature gating.
 * Each flag is a pure function that reads from process.env.
 */

/** Whether the generational lifecycle system is active */
export function isLifecycleEnabled(): boolean {
  return process.env['ARIA_LIFECYCLE_ENABLED'] === 'true';
}

/** Whether the embeddings/semantic memory system is active */
export function isEmbeddingsEnabled(): boolean {
  return process.env['ARIA_EMBEDDINGS_ENABLED'] === 'true';
}

/** Whether the implicit compass bias system is active */
export function isCompassBiasEnabled(): boolean {
  return process.env['ARIA_COMPASS_BIAS_ENABLED'] === 'true';
}

/** Whether the environmental imprinting pipeline (world → memory) is active */
export function isWorldImprintEnabled(): boolean {
  return process.env['ARIA_WORLD_IMPRINT_ENABLED'] === 'true';
}

/** Whether the sub-symbolic decision engine (T5) is active */
export function isDecisionEngineEnabled(): boolean {
  return process.env['ARIA_DECISION_ENGINE_ENABLED'] === 'true';
}

/** Whether the entropy-based vitality / death-by-entropy system (T6) is active */
export function isVitalityEnabled(): boolean {
  return process.env['ARIA_VITALITY_ENABLED'] === 'true';
}

/** Whether the vector-space generational inheritance system (T4) is active */
export function isVectorInheritanceEnabled(): boolean {
  return process.env['ARIA_VECTOR_INHERITANCE_ENABLED'] === 'true';
}
