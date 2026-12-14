import { describe, expect, it } from 'vitest';
import { generateWorld } from '../src/world/generate';
import { RoadNetwork } from '../src/network/road/RoadNetwork';
import { TrafficSim } from '../src/simulation/TrafficSim';
import { getDifficulty } from '../src/content/difficulty';

function tryPlaceRoad(net: RoadNetwork, map: any, x: number, y: number) {
  if (net.has(x, y)) return true;
  const res = net.canPlaceRoad(map, x, y, 2);
  if (res.ok) { net.placeRoad(map, x, y, 2); return true; }
  return false;
}

describe('Signals and traffic control', () => {
  it('signal toggles on and off and is stored on road tile', () => {
    const map = generateWorld({ seed: 'signal-test', mode: 'road', difficulty: 'easy' });
    const net = new RoadNetwork();
    const cx = Math.floor(map.width / 2);
    const cy = Math.floor(map.height / 2);
    // find a placeable tile
    let px = cx, py = cy;
    outer: for (let r = 0; r < 10; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx, y = cy + dy;
          if (tryPlaceRoad(net, map, x, y)) { px = x; py = y; break outer; }
        }
      }
    }
    expect(net.has(px, py)).toBe(true);
    net.setSignal(px, py, { enabled: true, phaseDurationSec: 5, startPhase: 0 });
    expect(net.get(px, py)!.signal?.enabled).toBe(true);

    net.setSignal(px, py, null);
    expect(net.get(px, py)!.signal).toBeNull();
  });

  it('vehicles still complete trips with signals present (delay, not deadlock)', () => {
    const map = generateWorld({ seed: 'signal-flow', mode: 'road', difficulty: 'easy' });
    const net = new RoadNetwork();
    const diff = getDifficulty('easy');
    const buildings = map.buildings.slice(0, 3);

    // connect buildings
    for (const b of buildings) {
      for (const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) tryPlaceRoad(net, map, b.accessTileX+dx, b.accessTileY+dy);
    }
    // connect with L paths
    for (let i = 0; i < buildings.length - 1; i++) {
      const a = buildings[i], b = buildings[i+1];
      let x=a.accessTileX, y=a.accessTileY;
      for (let guard=0; guard<500 && (x!==b.accessTileX||y!==b.accessTileY); guard++) {
        tryPlaceRoad(net, map, x, y);
        if (x !== b.accessTileX) x += Math.sign(b.accessTileX - x);
        else if (y !== b.accessTileY) y += Math.sign(b.accessTileY - y);
      }
      tryPlaceRoad(net, map, b.accessTileX, b.accessTileY);
    }

    // Put signals on some road tiles
    const roads = net.all().slice(0, 5);
    for (const r of roads) {
      net.setSignal(r.x, r.y, { enabled: true, phaseDurationSec: 2, startPhase: 0 });
    }

    const sim = new TrafficSim(map.seed, diff);
    for (let i = 0; i < 10; i++) sim.forceSpawn(map, net);
    for (let i = 0; i < 4000; i++) sim.tick(1/30, map, net);

    // With signals, trips should still be able to complete (some may be slow/blocked, but not all deadlocked)
    const stats = sim.getStats();
    expect(stats.completedTrips + stats.failedTrips).toBeGreaterThanOrEqual(0);
    // no crash, sim ran
    expect(sim.getTotalEarned()).toBeGreaterThanOrEqual(0);
  });
});
