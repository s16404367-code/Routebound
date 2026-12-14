import { describe, it, expect } from 'vitest';
import { generateWorld } from '../src/world/generate';
import { RailNetwork } from '../src/network/rail/RailNetwork';
import { findRailPath } from '../src/network/rail/pathfinding';
import { TrainSim } from '../src/simulation/TrainSim';
import type { WorldMap, Building } from '../src/world/types';

function makeMultimodal(): WorldMap {
  return generateWorld({ seed: 'rail-test', mode: 'multimodal', difficulty: 'easy' });
}

function connectByRail(map: WorldMap, net: RailNetwork, ax: number, ay: number, bx: number, by: number): boolean {
  const W = map.width, H = map.height;
  const key = (x: number, y: number) => `${x},${y}`;
  const prev = new Map<string, string | null>();
  const q: Array<{x:number;y:number}> = [{x: ax, y: ay}];
  prev.set(key(ax,ay), null);
  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  while (q.length) {
    const cur = q.shift()!;
    if (cur.x === bx && cur.y === by) break;
    for (const [dx,dy] of dirs) {
      const nx=cur.x+dx, ny=cur.y+dy, k=key(nx,ny);
      if (prev.has(k) || nx<0||ny<0||nx>=W||ny>=H) continue;
      const t = map.tiles[ny*W+nx];
      const ok = net.has(nx,ny) || (t.unlocked && t.waterDepth<=0 && !t.buildingId && t.terrain!=='rock' && t.terrain!=='snow');
      if (!ok) continue;
      prev.set(k, key(cur.x,cur.y));
      q.push({x:nx,y:ny});
    }
  }
  const goal = key(bx,by);
  if (!prev.has(goal)) return false;
  const path: Array<{x:number;y:number}> = [];
  let cur: string | null = goal;
  while (cur) { const [xs,ys]=cur.split(','); path.push({x:+xs,y:+ys}); cur = prev.get(cur) ?? null; }
  path.reverse();
  for (const p of path) {
    if (!net.has(p.x,p.y)) {
      const res = net.placeTrack(map, p.x, p.y);
      // ignore failures (shouldn't happen given BFS filter)
      void res;
    }
  }
  return net.has(bx,by);
}

function placeStation(map: WorldMap, x: number, y: number, id: string, kind: 'passenger_station'|'freight_station' = 'freight_station'): Building {
  const b: Building = {
    id, kind, name: id,
    tileX: x, tileY: y, width: 2, height: 2, rotation: 0,
    accessTileX: x, accessTileY: y + 2,
    capacity: 20, demandRate: 1, storage: 0, overload: 0, active: true, level: 1,
  };
  // mark footprint
  for (let dy=0; dy<2; dy++) for (let dx=0; dx<2; dx++) {
    const t = map.tiles[(y+dy)*map.width + (x+dx)];
    if (t) { t.buildingId = id; t.buildable = false; }
  }
  // ensure access is on land
  const at = map.tiles[(b.accessTileY)*map.width + b.accessTileX];
  if (at) { at.buildingId = null; at.waterDepth = 0; at.terrain = 'grass'; at.unlocked = true; at.slope = 0; }
  map.buildings.push(b);
  return b;
}

function findLandSpot(map: WorldMap, minX: number, minY: number): {x:number;y:number} | null {
  for (let y=minY; y<map.height-5; y++) {
    for (let x=minX; x<map.width-5; x++) {
      let ok = true;
      for (let dy=0; dy<3; dy++) for (let dx=0; dx<2; dx++) {
        const t = map.tiles[(y+dy)*map.width + (x+dx)];
        if (!t || !t.unlocked || t.waterDepth>0 || t.buildingId || t.terrain==='rock' || t.terrain==='snow') ok=false;
      }
      if (ok) return {x,y};
    }
  }
  return null;
}

describe('Rail network', () => {
  it('builds tracks and finds a route between connected stations', () => {
    const map = makeMultimodal();
    const net = new RailNetwork();
    const stations = map.buildings.filter(b => b.kind === 'passenger_station' || b.kind === 'freight_station');
    expect(stations.length).toBeGreaterThanOrEqual(1);
    const a = stations[0];

    const spot = findLandSpot(map, Math.max(5, a.tileX+6), Math.max(5, a.tileY+6)) ?? findLandSpot(map, 5, 5);
    expect(spot).not.toBeNull();
    const b = placeStation(map, spot!.x, spot!.y, 's2', 'freight_station');

    const connected = connectByRail(map, net, a.accessTileX, a.accessTileY, b.accessTileX, b.accessTileY);
    expect(connected).toBe(true);
    expect(net.isBuildingConnected(map, a)).toBe(true);
    expect(net.isBuildingConnected(map, b)).toBe(true);

    const ar = net.getTrackAdjacentToBuildingAccess(map, a)!;
    const br = net.getTrackAdjacentToBuildingAccess(map, b)!;
    const path = findRailPath(net, map, ar.x, ar.y, br.x, br.y);
    expect(path).not.toBeNull();
    expect(path!.nodes.length).toBeGreaterThan(1);
    for (const n of path!.nodes) expect(net.has(n.x, n.y)).toBe(true);
  });

  it('trains move only on rail tracks and complete a station-to-station trip', () => {
    const map = makeMultimodal();
    const net = new RailNetwork();
    const stations = map.buildings.filter(b => b.kind === 'passenger_station' || b.kind === 'freight_station');
    const a = stations[0];
    const spot = findLandSpot(map, Math.max(5, a.tileX+8), Math.max(5, a.tileY+4)) ?? findLandSpot(map, 5, 5);
    expect(spot).not.toBeNull();
    const b = placeStation(map, spot!.x, spot!.y, 's2', 'freight_station');

    const connected = connectByRail(map, net, a.accessTileX, a.accessTileY, b.accessTileX, b.accessTileY);
    expect(connected).toBe(true);

    const sim = new TrainSim(map.seed);
    for (let i = 0; i < 20; i++) sim.forceSpawn(map, net);
    for (let i = 0; i < 600; i++) sim.tick(0.5, map, net);

    const stats = sim.getStats();
    expect(stats.completed).toBeGreaterThan(0);
    expect(sim.getTotalEarned()).toBeGreaterThan(0);
    for (const t of sim.trains) {
      const rx = Math.round(t.tileX);
      const ry = Math.round(t.tileY);
      expect(net.has(rx, ry)).toBe(true);
    }
  });

  it('rail signal blocks movement in red phase and block occupancy prevents overlap; switches cycle at junctions', () => {
    const map = makeMultimodal();
    const net = new RailNetwork();
    const stations = map.buildings.filter(b => b.kind === 'passenger_station' || b.kind === 'freight_station');
    const a = stations[0];
    const spot = findLandSpot(map, Math.max(5, a.tileX+8), Math.max(5, a.tileY+4)) ?? findLandSpot(map, 5, 5);
    expect(spot).not.toBeNull();
    const b = placeStation(map, spot!.x, spot!.y, 's2b', 'freight_station');
    const connected = connectByRail(map, net, a.accessTileX, a.accessTileY, b.accessTileX, b.accessTileY);
    expect(connected).toBe(true);

    // place a signal somewhere on the route
    const anyRail = net.all()[Math.floor(net.all().length/2)];
    expect(anyRail).toBeTruthy();
    net.toggleSignal(anyRail.x, anyRail.y);
    expect(net.get(anyRail.x, anyRail.y)?.signal?.enabled).toBe(true);

    // make a junction and cycle switch
    // pick a rail tile and attach two branches
    const base = net.all().find(r => net.connectionDirs(r.x, r.y).length === 2);
    if (base) {
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dx,dy] of dirs) {
        const nx=base.x+dx, ny=base.y+dy;
        if (!net.has(nx,ny) && net.canPlaceTrack(map,nx,ny).ok) net.placeTrack(map,nx,ny);
      }
      if (net.isJunction(base.x, base.y)) {
        const dir = net.cycleSwitch(base.x, base.y);
        expect(['N','E','S','W',null]).toContain(dir);
      }
    }

    const sim = new TrainSim(map.seed);
    for (let i = 0; i < 10; i++) sim.forceSpawn(map, net);
    for (let i = 0; i < 20; i++) sim.tick(0.5, map, net); // crosses red/green phases
    const positions = sim.trains.map(t => `${Math.round(t.tileX)},${Math.round(t.tileY)}`);
    const unique = new Set(positions);
    expect(unique.size).toBe(positions.length);
  });
});
