import { getTile, inBounds } from '../../world/generate';
import type { WorldMap, Building } from '../../world/types';
import { OPPOSITE_RAIL_DIR, RAIL_DIRS, RAIL_DIR_VECTORS, type RailDir, type RailTile } from './types';

export function railKey(x: number, y: number): string {
  return `${x},${y}`;
}

export interface RailPlacementResult {
  ok: boolean;
  reason?: string;
  cost?: number;
}

export class RailNetwork {
  readonly tiles: Map<string, RailTile> = new Map();

  get(x: number, y: number): RailTile | undefined {
    return this.tiles.get(railKey(x, y));
  }

  has(x: number, y: number): boolean {
    return this.tiles.has(railKey(x, y));
  }

  set(tile: RailTile): void {
    this.tiles.set(railKey(tile.x, tile.y), tile);
  }

  delete(x: number, y: number): boolean {
    return this.tiles.delete(railKey(x, y));
  }

  all(): RailTile[] {
    return Array.from(this.tiles.values());
  }

  canPlaceTrack(map: WorldMap, x: number, y: number): RailPlacementResult {
    if (!inBounds(map, x, y)) return { ok: false, reason: 'Outside map bounds.' };
    const tile = getTile(map, x, y)!;
    if (!tile.unlocked) return { ok: false, reason: 'Tile is locked.' };
    if (tile.waterDepth > 0) return { ok: false, reason: 'Cannot place track on water (bridge/tunnel not in rail MVP).' };
    if (tile.buildingId) return { ok: false, reason: 'Cannot place track on a building.' };
    if (this.has(x, y)) return { ok: false, reason: 'Track already exists here.' };
    if (tile.terrain === 'rock' && tile.slope > 2.5) return { ok: false, reason: 'Terrain too steep for track.' };
    // Allow crossing roads (shared tile) - realistic crossing.
    return { ok: true, cost: 120 };
  }

  placeTrack(map: WorldMap, x: number, y: number): RailPlacementResult {
    const check = this.canPlaceTrack(map, x, y);
    if (!check.ok) return check;
    const t: RailTile = { x, y, signal: null, switchTo: {} };
    this.set(t);
    const tile = getTile(map, x, y);
    if (tile) tile.railId = railKey(x, y);
    return check;
  }

  canDemolishTrack(_map: WorldMap, x: number, y: number): RailPlacementResult {
    if (!this.has(x, y)) return { ok: false, reason: 'No track here.' };
    return { ok: true, cost: -30 };
  }

  demolishTrack(map: WorldMap, x: number, y: number): RailPlacementResult {
    const check = this.canDemolishTrack(map, x, y);
    if (!check.ok) return check;
    this.delete(x, y);
    const tile = getTile(map, x, y);
    if (tile) tile.railId = null;
    return check;
  }

  neighbors(x: number, y: number): RailTile[] {
    const out: RailTile[] = [];
    for (const dir of RAIL_DIRS) {
      const v = RAIL_DIR_VECTORS[dir];
      const n = this.get(x + v.dx, y + v.dy);
      if (n) out.push(n);
    }
    return out;
  }

  connectionDirs(x: number, y: number): RailDir[] {
    const out: RailDir[] = [];
    for (const dir of RAIL_DIRS) {
      const v = RAIL_DIR_VECTORS[dir];
      if (this.has(x + v.dx, y + v.dy)) out.push(dir);
    }
    return out;
  }

  isJunction(x: number, y: number): boolean {
    return this.connectionDirs(x, y).length >= 3;
  }

  /** Toggle a simple signal. */
  toggleSignal(x: number, y: number): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    if (t.signal?.enabled) t.signal = null;
    else t.signal = { enabled: true };
    return true;
  }

  /** Cycle junction switch preference: picks next connected direction as preferred exit for all entries. */
  cycleSwitch(x: number, y: number): RailDir | null {
    const t = this.get(x, y);
    if (!t) return null;
    const conns = this.connectionDirs(x, y);
    if (conns.length < 3) return null;
    // cycle a preferred "through" direction stored as special _pref
    const anyT = t as any;
    const current = anyT._pref as RailDir | undefined;
    const idx = current ? conns.indexOf(current) : -1;
    const next = conns[(idx + 1) % conns.length];
    anyT._pref = next;
    // Set switchTo: for each entry, prefer next if available, else straight else any.
    t.switchTo = {};
    for (const entry of RAIL_DIRS) {
      const candidates = conns.filter((d) => d !== OPPOSITE_RAIL_DIR[entry]);
      if (candidates.length === 0) continue;
      const pref = candidates.includes(next) ? next : (candidates.includes(entry) ? entry : candidates[0]);
      t.switchTo[entry] = pref;
    }
    return next;
  }

  getPreferredExit(x: number, y: number, entryDir: RailDir): RailDir | null {
    const t = this.get(x, y);
    const conns = this.connectionDirs(x, y);
    const candidates = conns.filter((d) => d !== OPPOSITE_RAIL_DIR[entryDir]);
    if (candidates.length === 0) return null;
    const pref = t?.switchTo?.[entryDir];
    if (pref && candidates.includes(pref)) return pref;
    // default: straight if possible, else first
    if (candidates.includes(entryDir)) return entryDir;
    return candidates[0];
  }

  getTrackAdjacentToBuildingAccess(map: WorldMap, building: Building): RailTile | null {
    const dirs = [
      { dx: 0, dy: -1 }, { dx: 1, dy: 0 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 },
    ];
    const { accessTileX: ax, accessTileY: ay } = building;
    for (const d of dirs) {
      const nx = ax + d.dx;
      const ny = ay + d.dy;
      const t = this.get(nx, ny);
      if (t) return t;
    }
    // also try access tile itself
    return this.get(ax, ay) ?? null;
  }

  isBuildingConnected(map: WorldMap, building: Building): boolean {
    return this.getTrackAdjacentToBuildingAccess(map, building) !== null;
  }
}
