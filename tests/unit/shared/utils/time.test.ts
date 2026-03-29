import { describe, it, expect, vi, afterEach } from 'vitest';
import { now, elapsed, isExpired } from '@/shared/utils/time';
import type { Timestamp } from '@/types/common';
import { createTimestamp } from '@/types/common';

describe('time utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('now()', () => {
    it('returns a branded Timestamp matching Date.now()', () => {
      vi.spyOn(Date, 'now').mockReturnValue(1000);
      const ts = now();
      expect(ts).toBe(1000);
    });
  });

  describe('elapsed()', () => {
    it('computes milliseconds between two timestamps', () => {
      const from = createTimestamp(1000);
      const to = createTimestamp(3500);
      expect(elapsed(from, to)).toBe(2500);
    });

    it('uses current time when "to" is omitted', () => {
      vi.spyOn(Date, 'now').mockReturnValue(5000);
      const from = createTimestamp(2000);
      expect(elapsed(from)).toBe(3000);
    });
  });

  describe('isExpired()', () => {
    it('returns true when TTL has passed', () => {
      vi.spyOn(Date, 'now').mockReturnValue(10000);
      const ts = createTimestamp(5000);
      expect(isExpired(ts, 3000)).toBe(true);
    });

    it('returns false when TTL has not passed', () => {
      vi.spyOn(Date, 'now').mockReturnValue(6000);
      const ts = createTimestamp(5000);
      expect(isExpired(ts, 3000)).toBe(false);
    });

    it('returns true when exactly at TTL boundary', () => {
      vi.spyOn(Date, 'now').mockReturnValue(8000);
      const ts = createTimestamp(5000);
      expect(isExpired(ts, 3000)).toBe(true);
    });
  });
});
