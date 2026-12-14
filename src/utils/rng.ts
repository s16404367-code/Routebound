/**
 * Deterministic seeded RNG utilities.
 * Never use Math.random() for simulation/world generation.
 */

export interface Rng {
  /** Returns a float in [0, 1). */
  next(): number;
  /** Returns an integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  /** Returns a float in [min, max). */
  float(min: number, max: number): number;
  /** Returns true with probability p (0..1). */
  chance(p: number): boolean;
  /** Picks an element from a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** Returns a new RNG forked from current state (for sub-systems). */
  fork(label?: string): Rng;
  /** Current internal state (for save/debug). */
  getState(): number;
}

export function hashStringToSeed(input: string): number {
  // FNV-1a 32-bit
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeSeed(seed: string | number): number {
  if (typeof seed === 'number') {
    const n = Number.isFinite(seed) ? Math.floor(Math.abs(seed)) : 0;
    return n === 0 ? 1 : n >>> 0;
  }
  const trimmed = seed.trim();
  if (trimmed === '') return 1;
  // If the user typed a plain integer, use it directly (stable and readable).
  if (/^-?\d+$/.test(trimmed)) {
    const n = Math.abs(parseInt(trimmed, 10));
    return (n === 0 ? 1 : n) >>> 0;
  }
  return hashStringToSeed(trimmed) || 1;
}

/** Mulberry32: small, fast, deterministic 32-bit PRNG. */
export function createRng(seed: string | number): Rng {
  let state = normalizeSeed(seed) >>> 0;

  function next(): number {
    // mulberry32 step
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  }

  function float(min: number, max: number): number {
    return min + next() * (max - min);
  }

  function chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return next() < p;
  }

  function pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Rng.pick called with empty array');
    }
    return items[int(0, items.length - 1)];
  }

  function fork(label?: string): Rng {
    // Derive a child seed from current state + label so forks are deterministic.
    const mix = label ? hashStringToSeed(label) : 0x9e3779b9;
    const childSeed = ((state ^ mix) + Math.floor(next() * 0xffffffff)) >>> 0;
    return createRng(childSeed || 1);
  }

  function getState(): number {
    return state >>> 0;
  }

  return { next, int, float, chance, pick, fork, getState };
}
