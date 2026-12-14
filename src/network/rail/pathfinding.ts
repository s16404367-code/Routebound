import type { WorldMap } from '../../world/types';
import type { RailNetwork } from './RailNetwork';
import { RAIL_DIRS, RAIL_DIR_VECTORS, type RailPathNode, type RailPathResult } from './types';

function key(x: number, y: number): string { return `${x},${y}`; }

export function findRailPath(
  net: RailNetwork,
  _map: WorldMap,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
): RailPathResult | null {
  if (!net.has(startX, startY) || !net.has(goalX, goalY)) return null;
  if (startX === goalX && startY === goalY) return { nodes: [{ x: startX, y: startY }], length: 0 };

  const startK = key(startX, startY);
  const goalK = key(goalX, goalY);
  const prev = new Map<string, string | null>();
  const q: Array<{x:number;y:number}> = [{ x: startX, y: startY }];
  prev.set(startK, null);

  while (q.length > 0) {
    const cur = q.shift()!;
    const ck = key(cur.x, cur.y);
    if (ck === goalK) break;
    for (const dir of RAIL_DIRS) {
      const v = RAIL_DIR_VECTORS[dir];
      const nx = cur.x + v.dx;
      const ny = cur.y + v.dy;
      const nk = key(nx, ny);
      if (prev.has(nk)) continue;
      if (!net.has(nx, ny)) continue;
      prev.set(nk, ck);
      q.push({ x: nx, y: ny });
    }
  }

  if (!prev.has(goalK)) return null;
  const nodes: RailPathNode[] = [];
  let cur: string | null = goalK;
  while (cur) {
    const [xs, ys] = cur.split(',');
    nodes.push({ x: Number(xs), y: Number(ys) });
    cur = prev.get(cur) ?? null;
  }
  nodes.reverse();
  return { nodes, length: Math.max(0, nodes.length - 1) };
}
