import type { WorldMap } from '../../world/types';
import { DIR_VECTORS, OPPOSITE_DIR, ROAD_DIRS, type RoadDir, type RoadPath, type RoadPathNode } from './types';
import { RoadNetwork, roadKey } from './RoadNetwork';

interface NodeState {
  x: number;
  y: number;
  entryDir: RoadDir | null; // direction used to ENTER this tile
}

function stateKey(x: number, y: number, entryDir: RoadDir | null): string {
  return `${x},${y},${entryDir ?? 'X'}`;
}

function heuristic(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by); // Manhattan on grid
}

interface CameFrom {
  x: number;
  y: number;
  entryDir: RoadDir | null;
}

export interface PathfindOptions {
  avoidNoEntry?: boolean;
}

export function findRoadPath(
  net: RoadNetwork,
  map: WorldMap,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  _options: PathfindOptions = {},
): RoadPath | null {
  if (!net.has(startX, startY) || !net.has(goalX, goalY)) return null;
  if (startX === goalX && startY === goalY) {
    return { nodes: [{ x: startX, y: startY }], length: 0, cost: 0 };
  }

  const open: string[] = [];
  const openSet = new Set<string>();
  const gScore = new Map<string, number>();
  const fScore = new Map<string, number>();
  const cameFrom = new Map<string, CameFrom | null>();

  const startK = stateKey(startX, startY, null);
  open.push(startK);
  openSet.add(startK);
  gScore.set(startK, 0);
  fScore.set(startK, heuristic(startX, startY, goalX, goalY));
  cameFrom.set(startK, null);

  let bestGoalKey: string | null = null;

  const maxIterations = 20000;
  let iterations = 0;

  while (open.length > 0 && iterations < maxIterations) {
    iterations++;
    // Pick node in open with lowest fScore (linear scan is fine for small graphs)
    let bestIdx = 0;
    let bestF = Infinity;
    for (let i = 0; i < open.length; i++) {
      const f = fScore.get(open[i]) ?? Infinity;
      if (f < bestF) { bestF = f; bestIdx = i; }
    }
    const currentKey = open.splice(bestIdx, 1)[0];
    openSet.delete(currentKey);

    const [cxStr, cyStr, cEntryStr] = currentKey.split(',');
    const cx = Number(cxStr);
    const cy = Number(cyStr);
    const cEntry = (cEntryStr === 'X' ? null : cEntryStr) as RoadDir | null;

    if (cx === goalX && cy === goalY) {
      bestGoalKey = currentKey;
      break;
    }

    const exits = net.getAllowedExits(map, cx, cy, cEntry);
    for (const dir of exits) {
      const v = DIR_VECTORS[dir];
      const nx = cx + v.dx;
      const ny = cy + v.dy;
      const nextTile = net.get(nx, ny);
      if (!nextTile) continue;

      // traversal cost: base 1 + penalty for lower speed / congestion proxy
      const tier = nextTile.tier;
      const speed = net.speedLimitKph(nx, ny);
      const speedFactor = Math.max(0.2, speed / 60); // normalize around 60kph
      // small tier preference so higher roads are slightly preferred
      const tierBonus = tier * 0.01;
      const stepCost = 1 / speedFactor - tierBonus + 0.001;

      const tentativeG = (gScore.get(currentKey) ?? Infinity) + stepCost;
      const nextKey = stateKey(nx, ny, dir);
      if (tentativeG < (gScore.get(nextKey) ?? Infinity)) {
        cameFrom.set(nextKey, { x: cx, y: cy, entryDir: cEntry });
        gScore.set(nextKey, tentativeG);
        fScore.set(nextKey, tentativeG + heuristic(nx, ny, goalX, goalY) * 0.8);
        if (!openSet.has(nextKey)) {
          open.push(nextKey);
          openSet.add(nextKey);
        }
      }
    }
  }

  if (!bestGoalKey) return null;

  // Reconstruct path
  const nodes: RoadPathNode[] = [];
  let cur: string | null = bestGoalKey;
  const guard = new Set<string>();
  while (cur) {
    if (guard.has(cur)) break; // safety
    guard.add(cur);
    const [xs, ys] = cur.split(',');
    nodes.push({ x: Number(xs), y: Number(ys) });
    const prev = cameFrom.get(cur);
    if (!prev) break;
    cur = stateKey(prev.x, prev.y, prev.entryDir);
  }
  nodes.reverse();

  return {
    nodes,
    length: Math.max(0, nodes.length - 1),
    cost: gScore.get(bestGoalKey) ?? nodes.length,
  };
}
