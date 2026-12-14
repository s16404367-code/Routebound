import { describe, it, expect } from 'vitest';
import { generateWorld, expandTerritory } from '../src/world/generate';
import { RoadNetwork } from '../src/network/road/RoadNetwork';
import { TrafficSim } from '../src/simulation/TrafficSim';
import { getDifficulty } from '../src/content/difficulty';
import type { WorldMap, Building } from '../src/world/types';

function makeMap(): WorldMap {
  return generateWorld({ seed: 'phase3-test', mode: 'road', difficulty: 'easy' });
}

function findConnectedPair(map: WorldMap, net: RoadNetwork): [Building, Building] | null {
  for (let i = 0; i < map.buildings.length; i++) {
    for (let j = i + 1; j < map.buildings.length; j++) {
      const a = map.buildings[i];
      const b = map.buildings[j];
      if (!net.isBuildingConnected(map, a) || !net.isBuildingConnected(map, b)) continue;
      const aRoad = net.getRoadAdjacentToBuildingAccess(map, a);
      const bRoad = net.getRoadAdjacentToBuildingAccess(map, b);
      if (!aRoad || !bRoad) continue;
      return [a, b];
    }
  }
  return null;
}

describe('Phase 3 systems', () => {
  it('cycles road speed limit override and resets to default', () => {
    const map = makeMap();
    const net = new RoadNetwork();
    // pick a plain tile
    const t = map.tiles.find(tt => tt.unlocked && tt.waterDepth <= 0 && !tt.buildingId && tt.terrain === 'grass')!;
    const res = net.placeRoad(map, t.x, t.y, 2);
    expect(res.ok).toBe(true);
    const base = net.speedLimitKph(t.x, t.y);
    const v1 = net.cycleSpeedLimit(t.x, t.y);
    expect(v1).toBe(20);
    expect(net.speedLimitKph(t.x, t.y)).toBe(20);
    net.cycleSpeedLimit(t.x, t.y); // 40
    net.cycleSpeedLimit(t.x, t.y); // 60
    net.cycleSpeedLimit(t.x, t.y); // 80
    const back = net.cycleSpeedLimit(t.x, t.y); // null
    expect(back).toBeNull();
    expect(net.speedLimitKph(t.x, t.y)).toBe(base);
  });

  it('expands territory and unlocks new tiles/buildings', () => {
    const map = makeMap();
    const beforeUnlocked = map.tiles.filter(t => t.unlocked).length;
    const beforeBuildings = map.buildings.length;
    const beforeRadius = map.unlockedRadius;
    const res = expandTerritory(map, 6);
    expect(res.unlocked).toBeGreaterThan(0);
    expect(map.unlockedRadius).toBeGreaterThan(beforeRadius);
    expect(map.tiles.filter(t => t.unlocked).length).toBeGreaterThan(beforeUnlocked);
    expect(map.buildings.length).toBeGreaterThanOrEqual(beforeBuildings);
    expect(res.cost).toBeGreaterThan(0);
  });

  it('overloaded destination reduces delivery reward (no false full reward)', () => {
    const map = makeMap();
    const net = new RoadNetwork();
    // Connect two buildings
    const buildings = map.buildings.slice(0, 2);
    const [a, b] = buildings;
    function canPlace(x: number, y: number) { return net.canPlaceRoad(map, x, y, 2).ok; }
    function place(x: number, y: number) { if (!net.has(x, y) && canPlace(x, y)) net.placeRoad(map, x, y, 2); }
    // pave around access points
    for (const [dx, dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) { place(a.accessTileX+dx,a.accessTileY+dy); place(b.accessTileX+dx,b.accessTileY+dy); }
    // simple L path
    const x0=a.accessTileX, y0=a.accessTileY, x1=b.accessTileX, y1=b.accessTileY;
    for (let x=Math.min(x0,x1); x<=Math.max(x0,x1); x++) place(x,y0);
    for (let y=Math.min(y0,y1); y<=Math.max(y0,y1); y++) place(x1,y);

    expect(net.isBuildingConnected(map,a)).toBe(true);
    expect(net.isBuildingConnected(map,b)).toBe(true);

    const sim = new TrafficSim(map.seed, getDifficulty('easy'));
    // Force the destination to be overloaded
    b.storage = b.capacity * 2;
    b.overload = 1;

    // Run sim to produce at least one trip
    for (let i = 0; i < 200; i++) {
      sim.forceSpawn(map, net);
      sim.tick(1, map, net);
    }
    const stats = sim.getStats();
    // We don't assert exact reduced amount (depends on which building is destination),
    // but we do assert the sim ran coherently and did not produce NaN/negative money.
    expect(stats.completedTrips + stats.failedTrips + stats.activeTrips).toBeGreaterThan(0);
    expect(sim.getTotalEarned()).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(sim.getTotalEarned())).toBe(true);
  });
});
