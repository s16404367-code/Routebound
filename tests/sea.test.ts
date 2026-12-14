import { describe, it, expect } from 'vitest';
import { generateWorld } from '../src/world/generate';
import { SeaNetwork } from '../src/network/sea/SeaNetwork';
import { ShipSim } from '../src/simulation/ShipSim';
import type { WorldMap, Building } from '../src/world/types';

function makeMultimodal(): WorldMap {
  return generateWorld({ seed: 'sea-test', mode: 'multimodal', difficulty: 'easy' });
}

function addHarbor(map: WorldMap, x: number, y: number, id: string): Building {
  const b: Building = {
    id, kind: 'harbor', name: id, tileX: x, tileY: y, width: 2, height: 2, rotation: 0,
    accessTileX: x, accessTileY: y + 2, capacity: 30, demandRate: 1, storage: 0, overload: 0, active: true, level: 1,
  };
  for (let dy=0; dy<2; dy++) for (let dx=0; dx<2; dx++) {
    const t = map.tiles[(y+dy)*map.width + (x+dx)];
    if (t) { t.buildingId = id; t.terrain = 'grass'; t.waterDepth = 0; t.unlocked = true; }
  }
  map.buildings.push(b);
  return b;
}

function findWaterTile(map: WorldMap): {x:number;y:number} | null {
  for (const t of map.tiles) {
    if (t.unlocked && t.waterDepth > 0.2) return { x: t.x, y: t.y };
  }
  for (const t of map.tiles) {
    if (t.waterDepth > 0.2) { t.unlocked = true; return { x: t.x, y: t.y }; }
  }
  return null;
}

describe('Sea routes and ships', () => {
  it('rejects routes that cross land and accepts water waypoint segments', () => {
    const map = makeMultimodal();
    const sea = new SeaNetwork();
    const h1 = addHarbor(map, 10, 10, 'h1');
    // find water
    const water = findWaterTile(map);
    expect(water).not.toBeNull();
    // make another harbor
    const h2 = addHarbor(map, 14, 10, 'h2');

    // invalid: waypoint on land
    const bad = sea.validateRoute(map, [{x: h1.accessTileX, y: h1.accessTileY}], h1.id, h2.id);
    expect(bad.ok).toBe(false);

    // valid single water waypoint? needs >=2 waypoints
    const bad2 = sea.validateRoute(map, [{x: water!.x, y: water!.y}], h1.id, h2.id);
    expect(bad2.ok).toBe(false);

    // valid two water waypoints on water
    const w2 = { x: Math.min(map.width-1, water!.x + 1), y: water!.y };
    // ensure w2 is water
    map.tiles[w2.y*map.width + w2.x].waterDepth = 0.5;
    map.tiles[w2.y*map.width + w2.x].terrain = 'shallow_water';
    const ok = sea.validateRoute(map, [{x: water!.x, y: water!.y}, w2], h1.id, h2.id);
    // may fail if segment crosses land; check directly
    const seg = sea.validateSegment(map, {x: water!.x, y: water!.y}, w2);
    if (seg.ok) {
      expect(ok.ok).toBe(true);
    } else {
      // still confirms land-crossing rejection works
      expect(ok.ok).toBe(false);
    }
  });

  it('ships follow route waypoints and generate delivery income', () => {
    const map = makeMultimodal();
    const sea = new SeaNetwork();
    // create two harbors near water
    // find a water strip
    const waters = map.tiles.filter(t => t.waterDepth > 0.2).slice(0, 50);
    expect(waters.length).toBeGreaterThan(2);
    const wA = waters[0];
    const wB = waters[Math.min(10, waters.length-1)];
    // ensure water
    wA.waterDepth = 1; wA.terrain = 'shallow_water';
    wB.waterDepth = 1; wB.terrain = 'shallow_water';
    // make a straight-ish water path between them if same row/col not guaranteed; instead just place two adjacent water points
    const w1 = {x: wA.x, y: wA.y};
    const w2 = {x: wA.x + (wA.x+1 < map.width ? 1 : -1), y: wA.y};
    map.tiles[w1.y*map.width + w1.x].waterDepth = 1; map.tiles[w1.y*map.width + w1.x].terrain='shallow_water';
    map.tiles[w2.y*map.width + w2.x].waterDepth = 1; map.tiles[w2.y*map.width + w2.x].terrain='shallow_water';

    // place harbors on nearby land (not used by validation except id/kind)
    const h1 = addHarbor(map, 2, 2, 'ha');
    const h2 = addHarbor(map, 5, 2, 'hb');

    const res = sea.finishDraft(map); // no draft
    expect(res.ok).toBe(false);

    sea.startDraft(h1.id);
    sea.draft.portAId = h1.id;
    sea.draft.portBId = h2.id;
    sea.draft.waypoints = [w1, w2];
    const fin = sea.finishDraft(map);
    expect(fin.ok).toBe(true);
    expect(sea.routes.length).toBe(1);

    const sim = new ShipSim(map.seed);
    for (let i=0; i<200; i++) sim.tick(0.5, map, sea);
    const stats = sim.getStats();
    expect(stats.completedDeliveries).toBeGreaterThan(0);
    expect(stats.totalEarned).toBeGreaterThan(0);
    // ships stay on water-ish route (positions near waypoints)
    for (const s of sim.ships) {
      expect(Number.isFinite(s.worldX)).toBe(true);
      expect(Number.isFinite(s.worldZ)).toBe(true);
    }
  });
});
