/**
 * ARIA — Time utilities using branded Timestamp
 */

import type { Timestamp } from '@/types/common';
import { createTimestamp } from '@/types/common';

/** Returns current time as branded Timestamp */
export function now(): Timestamp {
  return createTimestamp();
}

/** Returns milliseconds elapsed between two timestamps */
export function elapsed(from: Timestamp, to?: Timestamp): number {
  const end = to ?? now();
  return end - from;
}

/** Returns true if the timestamp is older than the given TTL in milliseconds */
export function isExpired(timestamp: Timestamp, ttlMs: number): boolean {
  return elapsed(timestamp) >= ttlMs;
}
