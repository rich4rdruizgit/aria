/**
 * ARIA — Branded types and common identifiers
 *
 * Branded types prevent accidental mixing of string/number IDs
 * that represent different domain concepts.
 */

// ── Branding utility ──────────────────────────────────────────────

/** Nominal-typing brand: makes `T` unique under key `K` */
export type Brand<T, K extends string> = T & { readonly __brand: K };

// ── Domain IDs ────────────────────────────────────────────────────

export type SignalId = Brand<string, 'SignalId'>;
export type InterpretationId = Brand<string, 'InterpretationId'>;
export type DecisionId = Brand<string, 'DecisionId'>;
export type SessionId = Brand<string, 'SessionId'>;
export type GrooveId = Brand<string, 'GrooveId'>;
export type MarkId = Brand<string, 'MarkId'>;
export type DispositionId = Brand<string, 'DispositionId'>;
export type HabitId = Brand<string, 'HabitId'>;
export type GenerationId = Brand<string, 'GenerationId'>;

/** Unix-epoch milliseconds, branded to prevent raw number confusion */
export type Timestamp = Brand<number, 'Timestamp'>;

// ── Factory helpers ───────────────────────────────────────────────

/** Create a branded ID value. The generic `T` must match the brand key. */
export function createId<T extends string>(value: string): Brand<string, T> {
  return value as Brand<string, T>;
}

/** Create a branded `Timestamp`. Defaults to `Date.now()`. */
export function createTimestamp(ms?: number): Timestamp {
  return (ms ?? Date.now()) as Timestamp;
}
