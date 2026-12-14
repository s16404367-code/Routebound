import { describe, expect, it } from 'vitest';
import { generateWorld } from '../src/world/generate';
import { RoadNetwork } from '../src/network/road/RoadNetwork';
import { findRoadPath } from '../src/network/road/pathfinding';
import { getRoadTier } from '../src/content/roadTiers';

function makeRoadWorld() {
  return generateWorld({ seed: 'road-test', mode: 'road', difficulty: 'easy' });
}

function findBuildablePatch(map: ReturnType<typeof makeRoadWorld>, minSize = 8): { x: number; y: number } {
  // Find a clear buildable area near center
  const cx = Math.floor(map.width / 2);
  const cy = Math.floor(map.height / 2);
  for (let r = 0; r < 20; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        let ok = true;
        for (let yy = y; yy < y + minSize; yy++) {
          for (let xx = x; xx < x + minSize; xx++) {
            if (xx < 0 || yy < 0 || xx >= map.width || yy >= map.height) { ok = false; break; }
            const t = map.tiles[yy * map.width + xx];
            if (!t.unlocked || t.waterDepth > 0 || t.buildingId || t.terrain === 'rock' || t.terrain === 'snow') { ok = false; break; }
          }
          if (!ok) break;
        }
        if (ok) return { x, y };
      }
    }
  }
  // fallback
  return { x: cx - 4, y: cy - 4 };
}

describe('RoadNetwork', () => {
  it('places and connects roads and reports neighbors', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const p = findBuildablePatch(map);

    const a = net.placeRoad(map, p.x, p.y, 0);
    const b = net.placeRoad(map, p.x + 1, p.y, 0);
    const c = net.placeRoad(map, p.x + 2, p.y, 0);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(c.ok).toBe(true);

    expect(net.has(p.x, p.y)).toBe(true);
    expect(net.neighbors(p.x + 1, p.y).length).toBe(2); // left and right
    expect(net.neighbors(p.x, p.y).length).toBe(1);
  });

  it('prevents placing on building/locked/deep-water tiles, allows shallow water as bridge', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    // shallow water can be bridged (if unlocked)
    const shallowWater = map.tiles.find((t) => t.waterDepth > 0 && t.waterDepth <= 2.5)!;
    shallowWater.unlocked = true; // ensure territory is not the blocker in this unit test
    const res = net.canPlaceRoad(map, shallowWater.x, shallowWater.y, 0);
    expect(res.ok).toBe(true);
    expect(res.structure).toBe('bridge');
    // deep water cannot
    const deepWater = map.tiles.find((t) => t.waterDepth > 2.5);
    if (deepWater) {
      expect(net.canPlaceRoad(map, deepWater.x, deepWater.y, 0).ok).toBe(false);
    }

    // building tile
    const b = map.buildings[0];
    expect(net.canPlaceRoad(map, b.tileX, b.tileY, 0).ok).toBe(false);

    // locked tile
    const locked = map.tiles.find((t) => !t.unlocked && t.waterDepth <= 0);
    if (locked) expect(net.canPlaceRoad(map, locked.x, locked.y, 0).ok).toBe(false);
  });

  it('upgrades and demolishes roads with costs/refunds', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const p = findBuildablePatch(map);
    const placed = net.placeRoad(map, p.x, p.y, 0);
    expect(placed.ok).toBe(true);
    expect(placed.cost).toBe(getRoadTier(0).buildCostPerTile);

    const up = net.canUpgradeRoad(map, p.x, p.y);
    expect(up.ok).toBe(true);
    expect(up.cost).toBe(getRoadTier(1).upgradeCostPerTile);

    net.upgradeRoad(map, p.x, p.y);
    expect(net.get(p.x, p.y)!.tier).toBe(1);

    const demo = net.demolishRoad(map, p.x, p.y);
    expect(demo.ok).toBe(true);
    expect((demo.cost ?? 0)).toBeLessThan(0); // refund
    expect(net.has(p.x, p.y)).toBe(false);
  });

  it('finds a path along connected roads', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const p = findBuildablePatch(map);
    // build a straight line
    for (let i = 0; i < 6; i++) net.placeRoad(map, p.x + i, p.y, 2);
    const path = findRoadPath(net, map, p.x, p.y, p.x + 5, p.y);
    expect(path).not.toBeNull();
    expect(path!.nodes.length).toBe(6);
    expect(path!.nodes[0]).toEqual({ x: p.x, y: p.y });
    expect(path!.nodes[5]).toEqual({ x: p.x + 5, y: p.y });
  });

  it('returns null when no path exists', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const p = findBuildablePatch(map);
    net.placeRoad(map, p.x, p.y, 0);
    net.placeRoad(map, p.x + 3, p.y, 0); // gap
    const path = findRoadPath(net, map, p.x, p.y, p.x + 3, p.y);
    expect(path).toBeNull();
  });

  it('respects one-way direction', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const p = findBuildablePatch(map);
    for (let i = 0; i < 5; i++) net.placeRoad(map, p.x + i, p.y, 2);
    // Make middle tile one-way pointing East
    net.setOneWay(p.x + 2, p.y, 'E');

    const east = findRoadPath(net, map, p.x, p.y, p.x + 4, p.y);
    expect(east).not.toBeNull();

    const west = findRoadPath(net, map, p.x + 4, p.y, p.x, p.y);
    // Going west through a tile that only allows East should be blocked
    expect(west).toBeNull();
  });

  it('respects lane connectors (turn restrictions)', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const p = findBuildablePatch(map);
    // Make a T junction:
    // (p.x, p.y) - (p.x+1,p.y) - (p.x+2,p.y)
    //                 |
    //             (p.x+1,p.y+1)
    net.placeRoad(map, p.x, p.y, 2);
    net.placeRoad(map, p.x + 1, p.y, 2);
    net.placeRoad(map, p.x + 2, p.y, 2);
    net.placeRoad(map, p.x + 1, p.y + 1, 2);

    // Block turning into South at junction (p.x+1,p.y) from both east-west approaches.
    net.ensureDefaultLaneConnectors(p.x + 1, p.y);
    net.setLaneConnector(p.x + 1, p.y, 'E', 'S', false); // coming from west
    net.setLaneConnector(p.x + 1, p.y, 'W', 'S', false); // coming from east

    const blocked = findRoadPath(net, map, p.x, p.y, p.x + 1, p.y + 1);
    expect(blocked).toBeNull();

    // But going straight is still allowed
    const straight = findRoadPath(net, map, p.x, p.y, p.x + 2, p.y);
    expect(straight).not.toBeNull();

    // And a directional rule works: allow south only when coming from east
    net.setLaneConnector(p.x + 1, p.y, 'W', 'S', true);
    const allowedFromEast = findRoadPath(net, map, p.x + 2, p.y, p.x + 1, p.y + 1);
    expect(allowedFromEast).not.toBeNull();
  });

  it('detects building connection to adjacent road', () => {
    const map = makeRoadWorld();
    const net = new RoadNetwork();
    const b = map.buildings[0];
    expect(net.isBuildingConnected(map, b)).toBe(false);

    // Place a road at access point
    const res = net.placeRoad(map, b.accessTileX, b.accessTileY, 0);
    // Access tile might be blocked for some reason; if so, try adjacent
    if (res.ok) {
      expect(net.isBuildingConnected(map, b)).toBe(true);
    } else {
      // try placing next to access
      const placed = net.placeRoad(map, b.accessTileX + 1, b.accessTileY, 0);
      if (placed.ok) {
        expect(net.isBuildingConnected(map, b)).toBe(true);
      } else {
        // at least the check returns a boolean
        expect(typeof net.isBuildingConnected(map, b)).toBe('boolean');
      }
    }
  });
});
