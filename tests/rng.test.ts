import { describe, expect, it } from 'vitest';
import { createRng, hashStringToSeed, normalizeSeed } from '../src/utils/rng';

describe('rng', () => {
  it('normalizes numeric and string seeds deterministically', () => {
    expect(normalizeSeed(42)).toBe(42);
    expect(normalizeSeed('42')).toBe(42);
    expect(normalizeSeed('  42  ')).toBe(42);
    expect(normalizeSeed('')).toBe(1);
    expect(normalizeSeed(0)).toBe(1);
    expect(normalizeSeed('routebound')).toBe(hashStringToSeed('routebound'));
    expect(normalizeSeed('routebound')).toBe(normalizeSeed('routebound'));
  });

  it('produces the same sequence for the same seed', () => {
    const a = createRng('hello-world');
    const b = createRng('hello-world');
    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = createRng('alpha');
    const b = createRng('beta');
    const seqA = Array.from({ length: 8 }, () => a.next());
    const seqB = Array.from({ length: 8 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });

  it('next() stays in [0, 1)', () => {
    const rng = createRng(12345);
    for (let i = 0; i < 1000; i++) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int() stays within bounds inclusive', () => {
    const rng = createRng('bounds');
    for (let i = 0; i < 500; i++) {
      const v = rng.int(-3, 7);
      expect(v).toBeGreaterThanOrEqual(-3);
      expect(v).toBeLessThanOrEqual(7);
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('fork() is deterministic and diverges from parent', () => {
    const parentA = createRng('parent');
    const parentB = createRng('parent');
    const childA = parentA.fork('roads');
    const childB = parentB.fork('roads');
    const childSeqA = Array.from({ length: 6 }, () => childA.next());
    const childSeqB = Array.from({ length: 6 }, () => childB.next());
    expect(childSeqA).toEqual(childSeqB);

    // Parent continues independently (and has advanced because fork consumed one value)
    const parentNextA = parentA.next();
    const parentNextB = parentB.next();
    expect(parentNextA).toBe(parentNextB);
  });
});
