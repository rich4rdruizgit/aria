import { describe, it, expect } from 'vitest';
import { clamp, normalizeToUnit, normalizeToSigned, lerp } from '@/shared/utils/clamp';

describe('clamp utilities', () => {
  describe('clamp()', () => {
    it('returns value when within range', () => {
      expect(clamp(5, 0, 10)).toBe(5);
    });

    it('clamps to min when below', () => {
      expect(clamp(-3, 0, 10)).toBe(0);
    });

    it('clamps to max when above', () => {
      expect(clamp(15, 0, 10)).toBe(10);
    });

    it('returns min when value equals min', () => {
      expect(clamp(0, 0, 10)).toBe(0);
    });

    it('returns max when value equals max', () => {
      expect(clamp(10, 0, 10)).toBe(10);
    });
  });

  describe('normalizeToUnit()', () => {
    it('clamps negative to 0', () => {
      expect(normalizeToUnit(-0.5)).toBe(0);
    });

    it('clamps above 1 to 1', () => {
      expect(normalizeToUnit(2.3)).toBe(1);
    });

    it('passes through values in [0, 1]', () => {
      expect(normalizeToUnit(0.7)).toBe(0.7);
    });
  });

  describe('normalizeToSigned()', () => {
    it('clamps below -1 to -1', () => {
      expect(normalizeToSigned(-5)).toBe(-1);
    });

    it('clamps above 1 to 1', () => {
      expect(normalizeToSigned(3)).toBe(1);
    });

    it('passes through values in [-1, 1]', () => {
      expect(normalizeToSigned(-0.3)).toBeCloseTo(-0.3);
    });
  });

  describe('lerp()', () => {
    it('returns a when t=0', () => {
      expect(lerp(10, 20, 0)).toBe(10);
    });

    it('returns b when t=1', () => {
      expect(lerp(10, 20, 1)).toBe(20);
    });

    it('returns midpoint when t=0.5', () => {
      expect(lerp(0, 100, 0.5)).toBe(50);
    });

    it('clamps t below 0', () => {
      expect(lerp(10, 20, -1)).toBe(10);
    });

    it('clamps t above 1', () => {
      expect(lerp(10, 20, 5)).toBe(20);
    });
  });
});
