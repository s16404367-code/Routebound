import { createNoise2D } from '../utils/noise';
import { createRng, normalizeSeed } from '../utils/rng';
import { DEFAULT_MAP_CONFIG, type MapConfig } from '../content/mapConfig';
import { getDifficulty, type DifficultyId } from '../content/difficulty';
import type { GameMode } from '../content/types';
import type { Building, BuildingKind, TerrainKind, Tile, WorldMap } from './types';

export interface GenerateWorldOptions {
  seed: string | number;
  mode: GameMode;
  difficulty: DifficultyId;
  config?: Partial<MapConfig>;
}

const BUILDING_NAMES: Record<BuildingKind, string[]> = {
  residential: ['Pine Houses', 'Maple Row', 'Cedar Court', 'Willow Homes', 'Hillview Homes', 'Oak Terrace', 'Sunny Block'],
  commercial: ['Corner Market', 'Harbour Shops', 'Riverside Mall', 'Station Bazaar', 'Central Stores', 'Market Square'],
  industrial: ['Brickworks', 'Timber Yard', 'Iron Depot', 'Freight Shed', 'Goods Plant', 'Cargo Works'],
  passenger_station: ['Central Station', 'North Station', 'Riverside Station', 'Junction Station'],
  freight_station: ['Freight Terminal', 'Cargo Yard Station', 'Logistics Depot', 'Rail Freight Hub'],
  harbor: ['Harbour Port', 'Pier Terminal', 'Dockyard Port', 'Seagate Harbour'],
};

export function tileIndex(width: number, x: number, y: number): number {
  return y * width + x;
}

export function inBounds(map: Pick<WorldMap, 'width' | 'height'>, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function getTile(map: WorldMap, x: number, y: number): Tile | undefined {
  if (!inBounds(map, x, y)) return undefined;
  return map.tiles[tileIndex(map.width, x, y)];
}

export function getTileOrThrow(map: WorldMap, x: number, y: number): Tile {
  const t = getTile(map, x, y);
  if (!t) throw new Error(`Tile out of bounds: (${x},${y})`);
  return t;
}

export function elevationAt(map: WorldMap, x: number, y: number): number {
  const t = getTile(map, x, y);
  return t ? t.elevation : 0;
}

export function isWater(map: WorldMap, x: number, y: number): boolean {
  const t = getTile(map, x, y);
  return !!t && t.waterDepth > 0;
}

export function isLand(map: WorldMap, x: number, y: number): boolean {
  const t = getTile(map, x, y);
  return !!t && t.waterDepth <= 0;
}

export function isBuildableLand(map: WorldMap, x: number, y: number): boolean {
  const t = getTile(map, x, y);
  return !!t && t.buildable && t.unlocked && !t.buildingId && !t.roadId;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function classifyTerrain(e: number, waterLevel: number, sandLevel: number, rockLevel: number, snowLevel: number, moisture: number): TerrainKind {
  if (e <= waterLevel - 0.06) return 'deep_water';
  if (e <= waterLevel) return 'shallow_water';
  if (e <= sandLevel) return 'sand';
  if (e >= snowLevel) return 'snow';
  if (e >= rockLevel) return 'rock';
  if (moisture > 0.58 && e < rockLevel - 0.05) return 'forest';
  return 'grass';
}

function computeSlope(tiles: Tile[], width: number, height: number, x: number, y: number): number {
  const t = tiles[tileIndex(width, x, y)];
  let maxDelta = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const n = tiles[tileIndex(width, nx, ny)];
    maxDelta = Math.max(maxDelta, Math.abs(n.elevation - t.elevation));
  }
  return maxDelta;
}

function canPlaceBuilding(tiles: Tile[], width: number, height: number, x: number, y: number, w: number, h: number, spacing: number): boolean {
  for (let dy = -spacing; dy < h + spacing; dy++) {
    for (let dx = -spacing; dx < w + spacing; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) {
        if (dx >= 0 && dy >= 0 && dx < w && dy < h) return false;
        continue;
      }
      const t = tiles[tileIndex(width, tx, ty)];
      const inside = dx >= 0 && dy >= 0 && dx < w && dy < h;
      if (inside) {
        if (!t.buildable || !t.unlocked || t.buildingId || t.roadId || t.waterDepth > 0) return false;
      } else {
        // spacing buffer: avoid crowding other buildings
        if (t.buildingId) return false;
      }
    }
  }
  return true;
}

function pickBuildingName(kind: BuildingKind, rng: ReturnType<typeof createRng>, used: Set<string>): string {
  const names = BUILDING_NAMES[kind];
  for (let i = 0; i < 20; i++) {
    const base = names[rng.int(0, names.length - 1)];
    const candidate = i < names.length ? base : `${base} ${rng.int(2, 9)}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }
  const fallback = `${kind} ${used.size + 1}`;
  used.add(fallback);
  return fallback;
}

function placeBuildings(map: WorldMap, rng: ReturnType<typeof createRng>, count: number, config: MapConfig): void {
  const { width, height, tiles } = map;
  const usedNames = new Set<string>();
  const kinds: BuildingKind[] = [];

  // Balanced mix: roughly 50% residential, 25% commercial, 25% industrial
  for (let i = 0; i < count; i++) {
    if (i % 4 === 0) kinds.push('industrial');
    else if (i % 4 === 1) kinds.push('commercial');
    else kinds.push('residential');
  }
  // Shuffle kinds deterministically
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = kinds[i];
    kinds[i] = kinds[j];
    kinds[j] = tmp;
  }

  // Generate candidate positions biased toward clusters
  const clusterCenters: { x: number; y: number; kindBias: BuildingKind }[] = [];
  const clusterCount = Math.max(3, Math.round(count / 3));
  for (let i = 0; i < clusterCount; i++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const cx = rng.int(8, width - 9);
      const cy = rng.int(8, height - 9);
      const t = tiles[tileIndex(width, cx, cy)];
      if (t.buildable && t.unlocked) {
        const bias: BuildingKind = i % 3 === 0 ? 'industrial' : i % 3 === 1 ? 'commercial' : 'residential';
        clusterCenters.push({ x: cx, y: cy, kindBias: bias });
        break;
      }
    }
  }
  if (clusterCenters.length === 0) {
    clusterCenters.push({ x: Math.floor(width / 2), y: Math.floor(height / 2), kindBias: 'residential' });
  }

  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    // pick a cluster center biased toward matching kind
    let center = clusterCenters[rng.int(0, clusterCenters.length - 1)];
    for (const c of clusterCenters) {
      if (c.kindBias === kind && rng.chance(0.6)) {
        center = c;
        break;
      }
    }

    const footprint = kind === 'industrial' ? { w: 3, h: 2 } : kind === 'commercial' ? { w: 2, h: 2 } : { w: 2, h: 2 };
    let placed = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      const radius = attempt < 30 ? 10 : attempt < 60 ? 20 : 35;
      const ox = rng.int(-radius, radius);
      const oy = rng.int(-radius, radius);
      const x = center.x + ox;
      const y = center.y + oy;
      if (x < 2 || y < 2 || x + footprint.w >= width - 2 || y + footprint.h >= height - 2) continue;
      if (!canPlaceBuilding(tiles, width, height, x, y, footprint.w, footprint.h, config.buildingMinSpacing)) continue;

      const id = `b_${map.nextBuildingId++}`;
      const access = pickAccessPoint(x, y, footprint.w, footprint.h, width, height, tiles, rng);
      const building: Building = {
        id,
        kind,
        name: pickBuildingName(kind, rng, usedNames),
        tileX: x,
        tileY: y,
        width: footprint.w,
        height: footprint.h,
        rotation: rng.int(0, 3),
        accessTileX: access.x,
        accessTileY: access.y,
        capacity: kind === 'industrial' ? 18 : kind === 'commercial' ? 14 : 10,
        demandRate: kind === 'industrial' ? 1.2 : kind === 'commercial' ? 1.0 : 0.8,
        storage: 0,
        overload: 0,
        active: true,
        level: 1,
      };
      map.buildings.push(building);
      for (let dy = 0; dy < footprint.h; dy++) {
        for (let dx = 0; dx < footprint.w; dx++) {
          tiles[tileIndex(width, x + dx, y + dy)].buildingId = id;
        }
      }
      // Mark access tile as reserved-adjacent (still buildable for road later, but not for another building)
      placed = true;
      break;
    }
    if (!placed) {
      // skip silently; map may be tight
    }
  }
}

function pickAccessPoint(
  bx: number,
  by: number,
  bw: number,
  bh: number,
  mapWidth: number,
  mapHeight: number,
  tiles: Tile[],
  rng: ReturnType<typeof createRng>,
): { x: number; y: number } {
  // Pick a tile adjacent to the building footprint that is on land/buildable.
  const candidates: { x: number; y: number }[] = [];
  const edges: { x: number; y: number }[] = [];
  for (let dx = 0; dx < bw; dx++) {
    edges.push({ x: bx + dx, y: by - 1 });
    edges.push({ x: bx + dx, y: by + bh });
  }
  for (let dy = 0; dy < bh; dy++) {
    edges.push({ x: bx - 1, y: by + dy });
    edges.push({ x: bx + bw, y: by + dy });
  }
  for (const p of edges) {
    if (p.x < 0 || p.y < 0 || p.x >= mapWidth || p.y >= mapHeight) continue;
    const t = tiles[tileIndex(mapWidth, p.x, p.y)];
    if (t.waterDepth <= 0 && !t.buildingId) candidates.push(p);
  }
  if (candidates.length === 0) {
    // fallback: just below
    return { x: Math.max(0, Math.min(mapWidth - 1, bx + Math.floor(bw / 2))), y: Math.max(0, Math.min(mapHeight - 1, by + bh)) };
  }
  return candidates[rng.int(0, candidates.length - 1)];
}

export function expandTerritory(map: WorldMap, addRadius: number = 6): { unlocked: number; cost: number; buildingsAdded: number } {
  const oldRadius = map.unlockedRadius;
  const cx = (map.width - 1) / 2;
  const cy = (map.height - 1) / 2;
  const maxR = Math.min(map.width, map.height) / 2 - 2;
  const newRadius = Math.min(maxR, oldRadius + addRadius);
  if (newRadius <= oldRadius + 0.5) return { unlocked: 0, cost: 0, buildingsAdded: 0 };

  let unlocked = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const distTiles = Math.sqrt(dx * dx + dy * dy);
      if (distTiles <= newRadius && distTiles > oldRadius) {
        const t = map.tiles[y * map.width + x];
        if (!t.unlocked) {
          t.unlocked = true;
          // Recompute buildability now that it's unlocked (same rules)
          const terrainOk = t.terrain === 'grass' || t.terrain === 'forest' || t.terrain === 'sand';
          t.buildable = terrainOk && t.waterDepth <= 0 && t.slope <= 1.8;
          unlocked++;
        }
      }
    }
  }
  map.unlockedRadius = newRadius;

  // Place a few new buildings in the newly unlocked ring
  const rng = createRng((map.seed ^ ((newRadius * 1000) | 0) ^ 0x99bb77dd) >>> 0);
  const cfg = DEFAULT_MAP_CONFIG;
  const before = map.buildings.length;
  placeBuildingsInRing(map, rng, Math.max(2, Math.floor(addRadius / 2)), cfg, oldRadius, newRadius);
  const buildingsAdded = map.buildings.length - before;

  const cost = Math.round(250 + unlocked * 2);
  return { unlocked, cost, buildingsAdded };
}

function placeBuildingsInRing(map: WorldMap, rng: ReturnType<typeof createRng>, count: number, config: MapConfig, minR: number, maxR: number): void {
  const { width, height, tiles } = map;
  const usedNames = new Set<string>(map.buildings.map(b => b.name));
  const kinds: BuildingKind[] = [];
  for (let i = 0; i < count; i++) {
    if (i % 3 === 0) kinds.push('industrial');
    else if (i % 3 === 1) kinds.push('commercial');
    else kinds.push('residential');
  }
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;

  for (const kind of kinds) {
    const footprint = kind === 'industrial' ? { w: 3, h: 2 } : { w: 2, h: 2 };
    let placed = false;
    for (let attempt = 0; attempt < 120; attempt++) {
      const angle = rng.next() * Math.PI * 2;
      const r = minR + 1 + rng.next() * Math.max(1, (maxR - minR - 2));
      const x = Math.round(cx + Math.cos(angle) * r);
      const y = Math.round(cy + Math.sin(angle) * r);
      if (x < 2 || y < 2 || x + footprint.w >= width - 2 || y + footprint.h >= height - 2) continue;
      // must be in ring
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx*dx+dy*dy);
      if (dist < minR || dist > maxR) continue;
      if (!canPlaceBuilding(tiles, width, height, x, y, footprint.w, footprint.h, config.buildingMinSpacing)) continue;
      const id = `b_${map.nextBuildingId++}`;
      const access = pickAccessPoint(x, y, footprint.w, footprint.h, width, height, tiles, rng);
      const building: Building = {
        id,
        kind,
        name: pickBuildingName(kind, rng, usedNames),
        tileX: x,
        tileY: y,
        width: footprint.w,
        height: footprint.h,
        rotation: rng.int(0, 3),
        accessTileX: access.x,
        accessTileY: access.y,
        capacity: kind === 'industrial' ? 18 : kind === 'commercial' ? 14 : 10,
        demandRate: kind === 'industrial' ? 1.2 : kind === 'commercial' ? 1.0 : 0.8,
        storage: 0,
        overload: 0,
        active: true,
        level: 1,
      };
      map.buildings.push(building);
      for (let dy = 0; dy < footprint.h; dy++) {
        for (let dx2 = 0; dx2 < footprint.w; dx2++) {
          tiles[tileIndex(width, x + dx2, y + dy)].buildingId = id;
        }
      }
      placed = true;
      break;
    }
    void placed;
  }
}

export function generateWorld(options: GenerateWorldOptions): WorldMap {
  const cfg: MapConfig = { ...DEFAULT_MAP_CONFIG, ...(options.config ?? {}) };
  const diff = getDifficulty(options.difficulty);
  const seedNum = normalizeSeed(options.seed);
  const seedLabel = String(options.seed);
  const rng = createRng(seedNum);
  const noise = createNoise2D(seedNum);
  const moistureNoise = createNoise2D(seedNum ^ 0xa5a5a5a5);
  const riverNoise = createNoise2D(seedNum ^ 0x5e5e5e5e);

  const { width, height, tileSize } = cfg;
  const tiles: Tile[] = new Array(width * height);

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxDist = Math.sqrt(cx * cx + cy * cy);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const nx = x * cfg.noiseScale;
      const ny = y * cfg.noiseScale;
      let e = noise.fbm2D(nx, ny, Math.max(3, cfg.noiseOctaves - 1), cfg.noisePersistence, cfg.noiseLacunarity);
      // normalize roughly from [-1,1] to [0,1]
      e = e * 0.5 + 0.5;

      // radial falloff to create coasts/islands
      const dx = (x - cx) / maxDist;
      const dy = (y - cy) / maxDist;
      const dist = Math.sqrt(dx * dx + dy * dy); // 0 center .. ~1 corner
      const falloff = Math.pow(dist, 1.25) * cfg.islandFalloff;
      e = clamp01(e - falloff);

      // carve some river/lake depressions using ridged noise (only in mid elevations)
      const r = riverNoise.fbm2D(nx * 1.4 + 40, ny * 1.4 + 40, 4, 0.55, 2.0);
      const ridge = 1 - Math.abs(r); // 0..1, 1 = ridge/valley line
      const riverMask = Math.max(0, (ridge - 0.935) / 0.065); // narrow channels
      if (e > cfg.waterLevel + 0.03 && e < 0.62) {
        e = clamp01(e - riverMask * 0.10);
      }

      const moisture = moistureNoise.fbm2D(nx * 1.1 + 200, ny * 1.1 + 200, 4, 0.5, 2.0) * 0.5 + 0.5;
      const terrain = classifyTerrain(e, cfg.waterLevel, cfg.sandLevel, cfg.rockLevel, cfg.snowLevel, moisture);
      const waterDepth = e <= cfg.waterLevel ? (cfg.waterLevel - e) * cfg.maxElevation : 0;
      const elevation = e * cfg.maxElevation;

      tiles[tileIndex(width, x, y)] = {
        x,
        y,
        elevation,
        terrain,
        waterDepth,
        walkable: waterDepth <= 0 && e < cfg.rockLevel,
        buildable: false, // computed after slope
        unlocked: false,
        roadId: null,
        railId: null,
        buildingId: null,
        slope: 0,
      };
    }
  }

  // Smooth pass: remove tiny isolated water/land speckles for cleaner lakes/coasts.
  const smoothIters = 2;
  for (let iter = 0; iter < smoothIters; iter++) {
    const toWater: number[] = [];
    const toLand: number[] = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = tileIndex(width, x, y);
        const t = tiles[idx];
        let waterN = 0;
        let landN = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const n = tiles[tileIndex(width, x + dx, y + dy)];
            if (n.waterDepth > 0) waterN++; else landN++;
          }
        }
        if (t.waterDepth > 0 && waterN <= 2) toLand.push(idx);
        if (t.waterDepth <= 0 && landN <= 2 && t.elevation < cfg.maxElevation * (cfg.waterLevel + 0.08)) toWater.push(idx);
      }
    }
    for (const idx of toLand) {
      const t = tiles[idx];
      // lift slightly above water
      const newE = (cfg.waterLevel + 0.02);
      t.elevation = newE * cfg.maxElevation;
      t.waterDepth = 0;
      t.terrain = classifyTerrain(newE, cfg.waterLevel, cfg.sandLevel, cfg.rockLevel, cfg.snowLevel, 0.45);
    }
    for (const idx of toWater) {
      const t = tiles[idx];
      const newE = (cfg.waterLevel - 0.02);
      t.elevation = newE * cfg.maxElevation;
      t.waterDepth = (cfg.waterLevel - newE) * cfg.maxElevation;
      t.terrain = classifyTerrain(newE, cfg.waterLevel, cfg.sandLevel, cfg.rockLevel, cfg.snowLevel, 0.45);
    }
  }

  // second pass: slope and buildability
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = tiles[tileIndex(width, x, y)];
      t.slope = computeSlope(tiles, width, height, x, y);
      const terrainOk = t.terrain === 'grass' || t.terrain === 'forest' || t.terrain === 'sand';
      t.buildable = terrainOk && t.waterDepth <= 0 && t.slope <= diff.buildableSlopeMax;
    }
  }

  // unlock initial territory
  const unlockRadius = diff.startingTerritoryRadius;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const distTiles = Math.sqrt(dx * dx + dy * dy);
      const t = tiles[tileIndex(width, x, y)];
      t.unlocked = distTiles <= unlockRadius;
      // Keep a ring around the playable area visible-but-locked (we still generated it).
    }
  }

  // Make sure the center is on land by nudging if necessary (gentle terraforming of a small patch)
  ensureStartingAreaLand(tiles, width, height, cfg, diff);

  const map: WorldMap = {
    seed: seedNum,
    seedLabel,
    width,
    height,
    tileSize,
    waterLevel: cfg.waterLevel * cfg.maxElevation,
    tiles,
    buildings: [],
    nextBuildingId: 1,
    unlockedRadius: unlockRadius,
    mode: options.mode,
    difficulty: options.difficulty,
    tick: 0,
  };

  placeBuildings(map, rng, cfg.initialBuildingCount, cfg);

  // Ensure at least a minimum number of buildings exist in unlocked area; if not, force-place on flattened land.
  if (map.buildings.length < 4) {
    forcePlaceStarterBuildings(map, rng);
  }

  // In multimodal mode, place starter station and harbour.
  if (options.mode === 'multimodal') {
    placeMultimodalStarters(map, rng, cfg);
  }

  return map;
}

function ensureStartingAreaLand(tiles: Tile[], width: number, height: number, cfg: MapConfig, diff: ReturnType<typeof getDifficulty>): void {
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  const radius = Math.max(6, Math.floor(diff.startingTerritoryRadius * 0.45));
  let landCount = 0;
  let total = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const t = tiles[tileIndex(width, x, y)];
      total++;
      if (t.waterDepth <= 0) landCount++;
    }
  }
  if (total === 0) return;
  const landRatio = landCount / total;
  if (landRatio >= 0.45) return; // enough land

  // Terraform: lift a central plateau
  for (let dy = -radius - 2; dy <= radius + 2; dy++) {
    for (let dx = -radius - 2; dx <= radius + 2; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > radius + 2) continue;
      const t = tiles[tileIndex(width, x, y)];
      const target = cfg.waterLevel + 0.08 + (1 - dist / (radius + 3)) * 0.12;
      if (t.elevation / cfg.maxElevation < target) {
        t.elevation = target * cfg.maxElevation;
        t.waterDepth = 0;
        t.terrain = dist > radius - 1 ? 'sand' : 'grass';
        t.walkable = true;
      }
    }
  }
  // recompute slope/buildable in affected area
  for (let dy = -radius - 4; dy <= radius + 4; dy++) {
    for (let dx = -radius - 4; dx <= radius + 4; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) continue;
      const t = tiles[tileIndex(width, x, y)];
      t.slope = computeSlope(tiles, width, height, x, y);
      const terrainOk = t.terrain === 'grass' || t.terrain === 'forest' || t.terrain === 'sand';
      t.buildable = terrainOk && t.waterDepth <= 0 && t.slope <= diff.buildableSlopeMax;
      const dxC = x - cx;
      const dyC = y - cy;
      t.unlocked = Math.sqrt(dxC * dxC + dyC * dyC) <= diff.startingTerritoryRadius;
    }
  }
}

function forcePlaceStarterBuildings(map: WorldMap, rng: ReturnType<typeof createRng>): void {
  const { width, height, tiles } = map;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  const needed: BuildingKind[] = ['residential', 'commercial', 'industrial', 'residential'];
  const usedNames = new Set<string>(map.buildings.map((b) => b.name));

  for (const kind of needed) {
    if (map.buildings.some((b) => b.kind === kind)) continue;
    for (let attempt = 0; attempt < 200; attempt++) {
      const x = cx + rng.int(-10, 10);
      const y = cy + rng.int(-10, 10);
      const w = kind === 'industrial' ? 3 : 2;
      const h = 2;
      if (x < 2 || y < 2 || x + w >= width - 2 || y + h >= height - 2) continue;
      // Force-flatten a small area for the starter building
      let ok = true;
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const t = tiles[tileIndex(width, x + dx, y + dy)];
          if (t.buildingId || t.roadId) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      for (let dy = -1; dy <= h; dy++) {
        for (let dx = -1; dx <= w; dx++) {
          const tx = x + dx;
          const ty = y + dy;
          if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
          const t = tiles[tileIndex(width, tx, ty)];
          t.waterDepth = 0;
          t.terrain = 'grass';
          t.walkable = true;
          t.buildable = true;
          t.unlocked = true;
          t.slope = 0;
          t.elevation = tiles[tileIndex(width, cx, cy)].elevation;
        }
      }
      const id = `b_${map.nextBuildingId++}`;
      const access = pickAccessPoint(x, y, w, h, width, height, tiles, rng);
      const b: Building = {
        id,
        kind,
        name: pickBuildingName(kind, rng, usedNames),
        tileX: x,
        tileY: y,
        width: w,
        height: h,
        rotation: 0,
        accessTileX: access.x,
        accessTileY: access.y,
        capacity: kind === 'industrial' ? 18 : kind === 'commercial' ? 14 : 10,
        demandRate: kind === 'industrial' ? 1.2 : kind === 'commercial' ? 1.0 : 0.8,
        storage: 0,
        overload: 0,
        active: true,
        level: 1,
      };
      map.buildings.push(b);
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          tiles[tileIndex(width, x + dx, y + dy)].buildingId = id;
        }
      }
      break;
    }
  }
}

function placeMultimodalStarters(map: WorldMap, rng: ReturnType<typeof createRng>, _cfg: MapConfig): void {
  placeStarterStation(map, rng);
  placeStarterHarbor(map, rng, 'Harbour Port');
  placeStarterHarbor(map, rng, 'North Dock');
}

function findBuildableFootprint(map: WorldMap, rng: ReturnType<typeof createRng>, w: number, h: number, nearCenterRadius: number): { x: number; y: number } | null {
  const { width, height, tiles } = map;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  for (let attempt = 0; attempt < 300; attempt++) {
    const r = rng.next() * nearCenterRadius;
    const a = rng.next() * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * r);
    const y = Math.round(cy + Math.sin(a) * r);
    if (x < 2 || y < 2 || x + w >= width - 2 || y + h >= height - 2) continue;
    if (canPlaceBuilding(tiles, width, height, x, y, w, h, 1)) return { x, y };
  }
  for (let y = 2; y < height - h - 2; y++) {
    for (let x = 2; x < width - w - 2; x++) {
      if (canPlaceBuilding(tiles, width, height, x, y, w, h, 1)) return { x, y };
    }
  }
  return null;
}

function placeStarterStation(map: WorldMap, rng: ReturnType<typeof createRng>): void {
  const footprint = { w: 3, h: 2 };
  const pos = findBuildableFootprint(map, rng, footprint.w, footprint.h, Math.max(10, map.unlockedRadius - 4));
  if (!pos) return;
  const { width, height, tiles } = map;
  const id = `b_${map.nextBuildingId++}`;
  const access = pickAccessPoint(pos.x, pos.y, footprint.w, footprint.h, width, height, tiles, rng);
  const building: Building = {
    id,
    kind: 'passenger_station',
    name: 'Central Station',
    tileX: pos.x,
    tileY: pos.y,
    width: footprint.w,
    height: footprint.h,
    rotation: 0,
    accessTileX: access.x,
    accessTileY: access.y,
    capacity: 24,
    demandRate: 1.5,
    storage: 0,
    overload: 0,
    active: true,
    level: 1,
  };
  map.buildings.push(building);
  for (let dy = 0; dy < footprint.h; dy++) {
    for (let dx = 0; dx < footprint.w; dx++) {
      tiles[tileIndex(width, pos.x + dx, pos.y + dy)].buildingId = id;
    }
  }
}

function placeStarterHarbor(map: WorldMap, rng: ReturnType<typeof createRng>, name = 'Harbour Port'): void {
  const { width, height, tiles } = map;
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;

  // If there is already a harbor, prefer a coastal spot on the same water body.
  const existingHarbor = map.buildings.find(b => b.kind === 'harbor');
  let allowedWater: Set<string> | null = null;
  if (existingHarbor) {
    // flood fill water from water adjacent to the existing harbor
    const start = findAdjacentWaterTile(map, existingHarbor);
    if (start) {
      allowedWater = floodWater(map, start.x, start.y);
    }
  }

  const candidates: { x: number; y: number; wx: number; wy: number }[] = [];
  for (let y = 2; y < height - 3; y++) {
    for (let x = 2; x < width - 3; x++) {
      const t = tiles[tileIndex(width, x, y)];
      if (!t.unlocked || t.waterDepth > 0 || t.buildingId || t.roadId) continue;
      if (t.terrain !== 'sand' && t.terrain !== 'grass') continue;
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      let waterNeighbor: {wx:number;wy:number} | null = null;
      for (const [dx,dy] of dirs) {
        const nx=x+dx, ny=y+dy;
        if (nx<0||ny<0||nx>=width||ny>=height) continue;
        const n = tiles[tileIndex(width,nx,ny)];
        if (n.waterDepth > 0.1) {
          if (!allowedWater || allowedWater.has(`${nx},${ny}`)) { waterNeighbor = {wx:nx,wy:ny}; break; }
        }
      }
      if (!waterNeighbor) continue;
      const ddx = x-cx, ddy=y-cy;
      const dist = Math.sqrt(ddx*ddx+ddy*ddy);
      if (dist > map.unlockedRadius + 2) continue;
      candidates.push({x,y, ...waterNeighbor});
    }
  }
  // fallback: ignore same-water constraint if none
  if (candidates.length === 0 && allowedWater) {
    for (let y = 2; y < height - 3; y++) {
      for (let x = 2; x < width - 3; x++) {
        const t = tiles[tileIndex(width, x, y)];
        if (!t.unlocked || t.waterDepth > 0 || t.buildingId || t.roadId) continue;
        if (t.terrain !== 'sand' && t.terrain !== 'grass') continue;
        const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
        let waterNeighbor: {wx:number;wy:number} | null = null;
        for (const [dx,dy] of dirs) {
          const nx=x+dx, ny=y+dy;
          if (nx<0||ny<0||nx>=width||ny>=height) continue;
          const n = tiles[tileIndex(width,nx,ny)];
          if (n.waterDepth > 0.1) { waterNeighbor = {wx:nx,wy:ny}; break; }
        }
        if (!waterNeighbor) continue;
        candidates.push({x,y, ...waterNeighbor});
      }
    }
  }
  if (candidates.length === 0) {
    const pos = findBuildableFootprint(map, rng, 3, 2, Math.max(8, map.unlockedRadius - 6));
    if (!pos) return;
    placeHarborBuilding(map, pos.x, pos.y, pos.x + 1, Math.min(map.height-1, pos.y + 2), name);
    return;
  }
  candidates.sort((a,b) => {
    const da = Math.abs(Math.sqrt((a.x-cx)**2+(a.y-cy)**2) - map.unlockedRadius*0.55);
    const db = Math.abs(Math.sqrt((b.x-cx)**2+(b.y-cy)**2) - map.unlockedRadius*0.55);
    return da-db;
  });
  // pick from top candidates but spread out from existing harbor
  const top = candidates.slice(0, Math.min(20, candidates.length));
  let pick = top[Math.floor(rng.next() * top.length)];
  if (existingHarbor) {
    let best = pick; let bestScore = -1;
    for (const c of top) {
      const d = Math.hypot(c.x - existingHarbor.tileX, c.y - existingHarbor.tileY);
      if (d > bestScore) { bestScore = d; best = c; }
    }
    pick = best;
  }
  const hx = Math.min(pick.x, width - 4);
  const hy = Math.min(pick.y, height - 3);
  let ok = true;
  for (let dy=0; dy<2; dy++) for (let dx=0; dx<3; dx++) {
    const t = tiles[tileIndex(width,hx+dx,hy+dy)];
    if (!t || t.waterDepth>0 || t.buildingId) ok = false;
  }
  if (!ok) {
    const pos = findBuildableFootprint(map, rng, 3, 2, Math.max(8, map.unlockedRadius - 6));
    if (!pos) return;
    placeHarborBuilding(map, pos.x, pos.y, pos.x + 1, Math.min(map.height-1, pos.y + 2), name);
    return;
  }
  const access = pickAccessPoint(hx, hy, 3, 2, width, height, tiles, rng);
  placeHarborBuilding(map, hx, hy, access.x, access.y, name);
}

function findAdjacentWaterTile(map: WorldMap, building: Building): {x:number;y:number} | null {
  // find water adjacent to building footprint or access point
  const points: Array<{x:number;y:number}> = [];
  for (let dy=-1; dy<=building.height; dy++) {
    for (let dx=-1; dx<=building.width; dx++) {
      points.push({x: building.tileX+dx, y: building.tileY+dy});
    }
  }
  points.push({x: building.accessTileX, y: building.accessTileY});
  for (const p of points) {
    if (p.x<0||p.y<0||p.x>=map.width||p.y>=map.height) continue;
    const t = map.tiles[p.y*map.width+p.x];
    if (t.waterDepth > 0.1) return {x:p.x,y:p.y};
  }
  // fallback nearest
  let best: {x:number;y:number} | null = null;
  let bestD = 1e9;
  for (const t of map.tiles) {
    if (t.waterDepth <= 0.1) continue;
    const d = Math.hypot(t.x - (building.tileX+building.width/2), t.y - (building.tileY+building.height/2));
    if (d < bestD) { bestD = d; best = {x:t.x,y:t.y}; }
  }
  return best;
}

function floodWater(map: WorldMap, sx: number, sy: number): Set<string> {
  const out = new Set<string>();
  const q: Array<{x:number;y:number}> = [{x:sx,y:sy}];
  out.add(`${sx},${sy}`);
  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  while (q.length) {
    const cur = q.shift()!;
    for (const [dx,dy] of dirs) {
      const nx=cur.x+dx, ny=cur.y+dy;
      if (nx<0||ny<0||nx>=map.width||ny>=map.height) continue;
      const k = `${nx},${ny}`;
      if (out.has(k)) continue;
      const t = map.tiles[ny*map.width+nx];
      if (t.waterDepth <= 0.1) continue;
      out.add(k);
      q.push({x:nx,y:ny});
    }
  }
  return out;
}

function placeHarborBuilding(map: WorldMap, x: number, y: number, accessX: number, accessY: number, name = 'Harbour Port'): void {
  const { width, height, tiles } = map;
  const id = `b_${map.nextBuildingId++}`;
  const building: Building = {
    id,
    kind: 'harbor',
    name,
    tileX: x,
    tileY: y,
    width: 3,
    height: 2,
    rotation: 0,
    accessTileX: accessX,
    accessTileY: accessY,
    capacity: 30,
    demandRate: 1.2,
    storage: 0,
    overload: 0,
    active: true,
    level: 1,
  };
  map.buildings.push(building);
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const t = tiles[tileIndex(width, x + dx, y + dy)];
      if (t) { t.buildingId = id; t.buildable = false; }
    }
  }
}

export function getBuildingsByKind(map: WorldMap, kind: BuildingKind): Building[] {
  return map.buildings.filter((b) => b.kind === kind);
}
