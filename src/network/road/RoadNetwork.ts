import { getRoadTier, ROAD_TIERS } from '../../content/roadTiers';
import type { WorldMap, Tile, Building } from '../../world/types';
import { getTile, inBounds, tileIndex } from '../../world/generate';
import {
  DIR_VECTORS,
  OPPOSITE_DIR,
  ROAD_DIRS,
  type LaneConnectorConfig,
  type RoadDir,
  type RoadPath,
  type RoadTile,
  type SignalConfig,
} from './types';

export function roadKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function parseRoadKey(key: string): { x: number; y: number } {
  const [x, y] = key.split(',').map(Number);
  return { x, y };
}

export interface PlacementResult {
  ok: boolean;
  reason?: string;
  cost?: number;
  structure?: 'normal' | 'bridge' | 'tunnel';
}

export class RoadNetwork {
  readonly tiles: Map<string, RoadTile> = new Map();

  get(x: number, y: number): RoadTile | undefined {
    return this.tiles.get(roadKey(x, y));
  }

  has(x: number, y: number): boolean {
    return this.tiles.has(roadKey(x, y));
  }

  size(): number {
    return this.tiles.size;
  }

  all(): RoadTile[] {
    return Array.from(this.tiles.values());
  }

  set(tile: RoadTile): void {
    this.tiles.set(roadKey(tile.x, tile.y), tile);
  }

  delete(x: number, y: number): RoadTile | undefined {
    const k = roadKey(x, y);
    const t = this.tiles.get(k);
    if (t) this.tiles.delete(k);
    return t;
  }

  /** Neighbouring road tiles (4-dir) */
  neighbors(x: number, y: number): { dir: RoadDir; tile: RoadTile }[] {
    const out: { dir: RoadDir; tile: RoadTile }[] = [];
    for (const dir of ROAD_DIRS) {
      const v = DIR_VECTORS[dir];
      const nx = x + v.dx;
      const ny = y + v.dy;
      const t = this.get(nx, ny);
      if (t) out.push({ dir, tile: t });
    }
    return out;
  }

  /** Which directions have adjacent roads? */
  connectionDirs(x: number, y: number): RoadDir[] {
    return this.neighbors(x, y).map((n) => n.dir);
  }

  isJunction(x: number, y: number): boolean {
    return this.connectionDirs(x, y).length >= 3;
  }

  isDeadEnd(x: number, y: number): boolean {
    return this.connectionDirs(x, y).length <= 1;
  }

  // ── Placement validation ──

  canPlaceRoad(map: WorldMap, x: number, y: number, tierIndex: number): PlacementResult {
    if (!inBounds(map, x, y)) return { ok: false, reason: 'Outside map bounds.' };
    const tile = getTile(map, x, y)!;
    if (!tile.unlocked) return { ok: false, reason: 'Tile is locked. Unlock more territory first.' };
    if (tile.buildingId) return { ok: false, reason: 'Cannot build on a building footprint.' };
    if (this.has(x, y)) return { ok: false, reason: 'There is already a road here. Use Upgrade instead.' };

    const tier = getRoadTier(tierIndex);
    let cost = Math.round(tier.buildCostPerTile);
    let structure: 'normal' | 'bridge' | 'tunnel' = 'normal';

    if (tile.waterDepth > 0) {
      // Bridge
      if (tile.waterDepth > 2.5) return { ok: false, reason: 'Water too deep for a bridge here.' };
      structure = 'bridge';
      cost = Math.round(cost * 2.6 + 30);
      return { ok: true, cost, structure } as any;
    }

    if (tile.terrain === 'rock' || tile.terrain === 'snow' || tile.slope > 2.5) {
      // Tunnel
      structure = 'tunnel';
      cost = Math.round(cost * 2.8 + 35);
      return { ok: true, cost, structure } as any;
    }

    return { ok: true, cost, structure } as any;
  }

  canUpgradeRoad(_map: WorldMap, x: number, y: number): PlacementResult {
    const road = this.get(x, y);
    if (!road) return { ok: false, reason: 'No road here to upgrade.' };
    if (road.tier >= ROAD_TIERS.length - 1) return { ok: false, reason: 'Road is already the highest tier (Highway).' };
    const nextTier = getRoadTier(road.tier + 1);
    return { ok: true, cost: Math.round(nextTier.upgradeCostPerTile) };
  }

  canDemolishRoad(_map: WorldMap, x: number, y: number): PlacementResult {
    const road = this.get(x, y);
    if (!road) return { ok: false, reason: 'No road here to demolish.' };
    const tier = getRoadTier(road.tier);
    let base = tier.buildCostPerTile;
    if (road.structure === 'bridge') base = Math.round(base * 2.6 + 30);
    if (road.structure === 'tunnel') base = Math.round(base * 2.8 + 35);
    const refund = Math.round(base * 0.25);
    return { ok: true, cost: -refund }; // negative = refund
  }

  placeRoad(map: WorldMap, x: number, y: number, tierIndex: number): PlacementResult {
    const check = this.canPlaceRoad(map, x, y, tierIndex);
    if (!check.ok) return check;
    const road: RoadTile = {
      x,
      y,
      tier: tierIndex,
      structure: (check.structure ?? 'normal'),
      mode: 'two_way',
      oneWayDir: null,
      signal: null,
      stopSign: false,
      yieldSign: false,
      noEntry: false,
      speedLimitOverride: null,
      laneConnectors: null,
    };
    this.set(road);
    const tile = getTile(map, x, y);
    if (tile) tile.roadId = roadKey(x, y);
    return check;
  }

  upgradeRoad(map: WorldMap, x: number, y: number): PlacementResult {
    const check = this.canUpgradeRoad(map, x, y);
    if (!check.ok) return check;
    const road = this.get(x, y)!;
    road.tier += 1;
    return check;
  }

  demolishRoad(map: WorldMap, x: number, y: number): PlacementResult {
    const check = this.canDemolishRoad(map, x, y);
    if (!check.ok) return check;
    this.delete(x, y);
    const tile = getTile(map, x, y);
    if (tile) tile.roadId = null;
    return check;
  }

  // ── Building access ──

  /** Find the road tile adjacent to a building's access point (if any). */
  getRoadAdjacentToBuildingAccess(map: WorldMap, building: Building): RoadTile | null {
    // Check the access tile itself first (if someone placed a road on it)
    const onAccess = this.get(building.accessTileX, building.accessTileY);
    if (onAccess) return onAccess;
    // Then check neighbors of access tile
    for (const dir of ROAD_DIRS) {
      const v = DIR_VECTORS[dir];
      const nx = building.accessTileX + v.dx;
      const ny = building.accessTileY + v.dy;
      const r = this.get(nx, ny);
      if (r) return r;
    }
    // Also check any road adjacent to the building footprint (fallback)
    for (let dy = -1; dy <= building.height; dy++) {
      for (let dx = -1; dx <= building.width; dx++) {
        const onEdge = dx === -1 || dy === -1 || dx === building.width || dy === building.height;
        if (!onEdge) continue;
        const x = building.tileX + dx;
        const y = building.tileY + dy;
        const r = this.get(x, y);
        if (r) return r;
      }
    }
    return null;
  }

  isBuildingConnected(map: WorldMap, building: Building): boolean {
    return this.getRoadAdjacentToBuildingAccess(map, building) !== null;
  }

  // ── Movement rules (graph traversal) ──

  /**
   * Can a vehicle travel from tile (x,y) into adjacent tile (nx,ny) in direction `dir`?
   * Respects one-way, no-entry, and lane connectors.
   */
  canTraverse(_map: WorldMap, x: number, y: number, dir: RoadDir): boolean {
    const from = this.get(x, y);
    if (!from) return false;
    const v = DIR_VECTORS[dir];
    const nx = x + v.dx;
    const ny = y + v.dy;
    const to = this.get(nx, ny);
    if (!to) return false;

    // one-way: leaving 'from' must align with oneWayDir
    if (from.mode === 'one_way' && from.oneWayDir && from.oneWayDir !== dir) {
      return false;
    }
    // entering 'to': if 'to' is one-way, we can only enter it in its allowed direction
    if (to.mode === 'one_way' && to.oneWayDir) {
      // entering from 'dir' means we came along 'dir' - that's fine as long as to.oneWayDir is not opposite
      // Actually entry is allowed if the tile's oneWayDir is the same as travel dir (we're going with flow)
      // OR if the tile's oneWayDir is not the opposite. But simpler: one-way means travel through tile is only in oneWayDir.
      if (to.oneWayDir === OPPOSITE_DIR[dir]) return false;
    }

    // no-entry on destination
    if (to.noEntry) return false;

    // lane connectors on the 'from' junction: if configured, check allowed outgoing
    if (from.laneConnectors) {
      // We need the incoming direction (how we entered 'from') to know which connector applies.
      // Without incoming context we allow (pathfinder will check turn-by-turn).
      // This function is used for simple adjacency; turn-level checks are done in pathfinding.
    }

    return true;
  }

  /**
   * Turn-aware traversal: can we enter `from` via `entryDir` and leave toward `exitDir`?
   * entryDir is the direction we traveled to ARRIVE at `from` (i.e. we came from opposite of entryDir).
   */
  canTurn(from: RoadTile, entryDir: RoadDir | null, exitDir: RoadDir): boolean {
    // Exit must be allowed by one-way on from
    if (from.mode === 'one_way' && from.oneWayDir && from.oneWayDir !== exitDir) return false;

    // Lane connectors
    if (from.laneConnectors && entryDir) {
      const allowed = from.laneConnectors.allowed[entryDir];
      if (allowed) {
        return allowed.includes(exitDir);
      }
      // No rule for this entry dir -> allow all by default
    }

    // Default: no U-turn unless it's a dead end (only way back)
    if (entryDir && exitDir === OPPOSITE_DIR[entryDir]) {
      const conns = this.connectionDirs(from.x, from.y);
      if (conns.length > 1) return false;
    }
    return true;
  }

  getAllowedExits(map: WorldMap, x: number, y: number, entryDir: RoadDir | null): RoadDir[] {
    const from = this.get(x, y);
    if (!from) return [];
    const exits: RoadDir[] = [];
    for (const dir of ROAD_DIRS) {
      if (!this.canTraverse(map, x, y, dir)) continue;
      if (!this.canTurn(from, entryDir, dir)) continue;
      exits.push(dir);
    }
    return exits;
  }

  // ── Signals ──

  setSignal(x: number, y: number, config: SignalConfig | null): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    t.signal = config;
    return true;
  }

  toggleStopSign(x: number, y: number): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    t.stopSign = !t.stopSign;
    if (t.stopSign) { t.yieldSign = false; t.noEntry = false; }
    return true;
  }

  toggleYieldSign(x: number, y: number): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    t.yieldSign = !t.yieldSign;
    if (t.yieldSign) { t.stopSign = false; t.noEntry = false; }
    return true;
  }

  toggleNoEntry(x: number, y: number): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    t.noEntry = !t.noEntry;
    if (t.noEntry) { t.stopSign = false; t.yieldSign = false; }
    return true;
  }

  setOneWay(x: number, y: number, dir: RoadDir | null): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    if (dir === null) {
      t.mode = 'two_way';
      t.oneWayDir = null;
    } else {
      t.mode = 'one_way';
      t.oneWayDir = dir;
    }
    return true;
  }

  cycleSpeedLimit(x: number, y: number): number | null {
    const t = this.get(x, y);
    if (!t) return null;
    const options: (number | null)[] = [null, 20, 40, 60, 80];
    const idx = options.indexOf(t.speedLimitOverride);
    t.speedLimitOverride = options[(idx + 1) % options.length];
    return t.speedLimitOverride;
  }

  /**
   * Returns the effective speed limit for a road tile in kph.
   */
  speedLimitKph(x: number, y: number): number {
    const t = this.get(x, y);
    if (!t) return 0;
    const tier = getRoadTier(t.tier);
    return t.speedLimitOverride ?? tier.speedLimitKph;
  }

  /**
   * Simple lane-connector default: allow all outgoing except U-turn when multiple exits exist.
   */
  ensureDefaultLaneConnectors(x: number, y: number): LaneConnectorConfig {
    const t = this.get(x, y);
    if (t?.laneConnectors) return t.laneConnectors;
    const cfg: LaneConnectorConfig = { allowed: {} };
    const conns = this.connectionDirs(x, y);
    for (const entry of ROAD_DIRS) {
      const outs = conns.filter((d) => d !== OPPOSITE_DIR[entry] || conns.length === 1);
      cfg.allowed[entry] = outs.length > 0 ? outs : conns;
    }
    if (t) t.laneConnectors = cfg;
    return cfg;
  }

  setLaneConnector(x: number, y: number, entryDir: RoadDir, exitDir: RoadDir, allowed: boolean): boolean {
    const t = this.get(x, y);
    if (!t) return false;
    if (!t.laneConnectors) t.laneConnectors = this.ensureDefaultLaneConnectors(x, y);
    const current = t.laneConnectors.allowed[entryDir] ?? [];
    const set = new Set(current);
    if (allowed) set.add(exitDir);
    else set.delete(exitDir);
    t.laneConnectors.allowed[entryDir] = Array.from(set);
    return true;
  }
}
