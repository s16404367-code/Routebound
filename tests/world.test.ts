import { describe, expect, it } from 'vitest';
import { generateWorld, getTile, inBounds, isLand, isWater } from '../src/world/generate';

describe('world generation', () => {
  it('is deterministic for the same seed/mode/difficulty', () => {
    const a = generateWorld({ seed: 'routebound-42', mode: 'road', difficulty: 'medium' });
    const b = generateWorld({ seed: 'routebound-42', mode: 'road', difficulty: 'medium' });

    expect(a.seed).toBe(b.seed);
    expect(a.width).toBe(b.width);
    expect(a.height).toBe(b.height);
    expect(a.buildings.length).toBe(b.buildings.length);
    expect(a.buildings.map((bld) => ({ ...bld }))).toEqual(b.buildings.map((bld) => ({ ...bld })));

    // Spot-check a sampling of tiles for equality
    for (let i = 0; i < a.tiles.length; i += 97) {
      const ta = a.tiles[i];
      const tb = b.tiles[i];
      expect(ta.elevation).toBe(tb.elevation);
      expect(ta.terrain).toBe(tb.terrain);
      expect(ta.waterDepth).toBe(tb.waterDepth);
      expect(ta.buildable).toBe(tb.buildable);
      expect(ta.unlocked).toBe(tb.unlocked);
    }
  });

  it('produces different maps for different seeds', () => {
    const a = generateWorld({ seed: 'alpha', mode: 'road', difficulty: 'medium' });
    const b = generateWorld({ seed: 'beta', mode: 'road', difficulty: 'medium' });
    // Very likely different; compare a few tiles
    let differences = 0;
    for (let i = 0; i < a.tiles.length; i += 50) {
      if (Math.abs(a.tiles[i].elevation - b.tiles[i].elevation) > 0.001) differences++;
    }
    expect(differences).toBeGreaterThan(5);
  });

  it('contains both land and water tiles', () => {
    const map = generateWorld({ seed: 'coast-check', mode: 'road', difficulty: 'medium' });
    let land = 0;
    let water = 0;
    for (const t of map.tiles) {
      if (t.waterDepth > 0) water++;
      else land++;
    }
    expect(land).toBeGreaterThan(100);
    expect(water).toBeGreaterThan(100);
  });

  it('classifies water/land consistently', () => {
    const map = generateWorld({ seed: 'water-land', mode: 'road', difficulty: 'easy' });
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const t = getTile(map, x, y)!;
        expect(isWater(map, x, y)).toBe(t.waterDepth > 0);
        expect(isLand(map, x, y)).toBe(t.waterDepth <= 0);
        expect(isWater(map, x, y)).not.toBe(isLand(map, x, y));
      }
    }
  });

  it('buildable tiles are land with acceptable terrain (intrinsic suitability)', () => {
    const map = generateWorld({ seed: 'buildable', mode: 'road', difficulty: 'medium' });
    for (const t of map.tiles) {
      if (t.buildable) {
        expect(t.waterDepth).toBe(0);
        expect(['grass', 'forest', 'sand']).toContain(t.terrain);
        expect(t.slope).toBeLessThanOrEqual(2.0); // medium difficulty slope max is 1.7; allow small float margin
      }
    }
    // And there should be some buildable tiles that are locked (outside territory)
    const lockedBuildable = map.tiles.filter((t) => t.buildable && !t.unlocked);
    const unlockedBuildable = map.tiles.filter((t) => t.buildable && t.unlocked);
    expect(unlockedBuildable.length).toBeGreaterThan(0);
    // lockedBuildable may be 0 on tiny maps but on 96x96 it's very likely
    expect(lockedBuildable.length).toBeGreaterThan(0);
  });

  it('spawns initial buildings on valid unlocked land tiles', () => {
    const map = generateWorld({ seed: 'buildings', mode: 'road', difficulty: 'medium' });
    expect(map.buildings.length).toBeGreaterThanOrEqual(4);
    const kinds = new Set(map.buildings.map((b) => b.kind));
    expect(kinds.has('residential')).toBe(true);
    expect(kinds.has('commercial')).toBe(true);
    expect(kinds.has('industrial')).toBe(true);

    for (const b of map.buildings) {
      expect(inBounds(map, b.tileX, b.tileY)).toBe(true);
      expect(inBounds(map, b.accessTileX, b.accessTileY)).toBe(true);
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) {
          const t = getTile(map, b.tileX + dx, b.tileY + dy)!;
          expect(t.buildingId).toBe(b.id);
          expect(t.waterDepth).toBe(0);
          expect(t.unlocked).toBe(true);
        }
      }
    }
  });

  it('has an unlocked center area with some buildable land', () => {
    const map = generateWorld({ seed: 'center', mode: 'road', difficulty: 'hard' });
    const cx = Math.floor(map.width / 2);
    const cy = Math.floor(map.height / 2);
    let unlocked = 0;
    let buildable = 0;
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const t = getTile(map, cx + dx, cy + dy)!;
        if (t.unlocked) unlocked++;
        if (t.buildable) buildable++;
      }
    }
    expect(unlocked).toBeGreaterThan(80);
    expect(buildable).toBeGreaterThan(20);
  });

  it('difficulty affects starting territory radius', () => {
    const easy = generateWorld({ seed: 'diff', mode: 'road', difficulty: 'easy' });
    const hard = generateWorld({ seed: 'diff', mode: 'road', difficulty: 'hard' });
    const countUnlocked = (m: typeof easy) => m.tiles.filter((t) => t.unlocked).length;
    expect(countUnlocked(easy)).toBeGreaterThan(countUnlocked(hard));
  });
});
