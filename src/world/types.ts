import type { DifficultyId } from '../content/difficulty';
import type { GameMode } from '../content/types';

export type TerrainKind = 'deep_water' | 'shallow_water' | 'sand' | 'grass' | 'forest' | 'rock' | 'snow';

export interface Tile {
  x: number;
  y: number;
  elevation: number; // 0..maxElevation (world units, before water clamp)
  terrain: TerrainKind;
  waterDepth: number; // 0 if land
  walkable: boolean; // land & not too steep
  buildable: boolean; // can place buildings
  unlocked: boolean; // territory unlocked
  roadId: string | null;
  railId: string | null;
  buildingId: string | null;
  // movement/build helpers
  slope: number; // max elevation delta to neighbours
}

export type BuildingKind = 'residential' | 'commercial' | 'industrial' | 'passenger_station' | 'freight_station' | 'harbor';

export interface Building {
  id: string;
  kind: BuildingKind;
  name: string;
  tileX: number; // anchor tile (top-left of footprint)
  tileY: number;
  width: number; // tiles
  height: number; // tiles
  rotation: number; // 0..3 (90deg steps)
  accessTileX: number; // tile where road connection is expected
  accessTileY: number;
  capacity: number; // people/cargo units
  demandRate: number; // trips per minute baseline
  storage: number; // current stored cargo/passengers waiting
  overload: number; // 0..1
  active: boolean;
  level: number;
}

export interface WorldMap {
  seed: number;
  seedLabel: string;
  width: number;
  height: number;
  tileSize: number;
  waterLevel: number; // world-unit Y of water surface
  tiles: Tile[]; // row-major: y * width + x
  buildings: Building[];
  nextBuildingId: number;
  unlockedRadius: number;
  mode: GameMode;
  difficulty: DifficultyId;
  tick: number;
}

export interface Point2 {
  x: number;
  y: number;
}
