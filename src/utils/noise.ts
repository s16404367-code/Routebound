import { createRng } from './rng';

/**
 * Small seeded 2D value noise with FBM. Deterministic for a given seed.
 * Good enough for terrain heightmaps (not used for crypto).
 */

export interface Noise2D {
  /** Returns noise in approximately [-1, 1]. */
  noise2D(x: number, y: number): number;
  /** Fractal Brownian motion, returns approx [-1, 1]. */
  fbm2D(x: number, y: number, octaves: number, persistence: number, lacunarity: number): number;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createNoise2D(seed: string | number): Noise2D {
  // Build a permutation table from seeded RNG.
  const rng = createRng(seed);
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  // Fisher-Yates shuffle
  for (let i = 255; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];

  // 8 gradient directions
  const grads: [number, number][] = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];

  function grad(hash: number, x: number, y: number): number {
    const g = grads[hash & 7];
    return g[0] * x + g[1] * y;
  }

  function noise2D(x: number, y: number): number {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);

    const aa = perm[perm[xi] + yi];
    const ab = perm[perm[xi] + yi + 1];
    const ba = perm[perm[xi + 1] + yi];
    const bb = perm[perm[xi + 1] + yi + 1];

    const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
    const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v);
  }

  function fbm2D(x: number, y: number, octaves: number, persistence: number, lacunarity: number): number {
    let total = 0;
    let amplitude = 1;
    let frequency = 1;
    let maxAmp = 0;
    for (let i = 0; i < octaves; i++) {
      total += noise2D(x * frequency, y * frequency) * amplitude;
      maxAmp += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }
    return maxAmp === 0 ? 0 : total / maxAmp;
  }

  return { noise2D, fbm2D };
}
