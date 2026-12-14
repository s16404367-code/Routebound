export interface MapConfig {
  width: number;
  height: number;
  tileSize: number; // world units per tile
  waterLevel: number; // elevation <= waterLevel is underwater
  sandLevel: number; // elevation <= sandLevel (and above water) is beach/sand
  snowLevel: number; // elevation >= snowLevel is snowy peak
  rockLevel: number; // elevation >= rockLevel is rocky/mountain
  maxElevation: number; // elevation scale
  noiseScale: number;
  noiseOctaves: number;
  noisePersistence: number;
  noiseLacunarity: number;
  islandFalloff: number; // 0..1 how strongly edges push down (makes islands/coasts)
  minBuildableSlope: number; // not used directly; difficulty overrides
  initialUnlockedRadius: number; // fallback, difficulty overrides
  // building generation
  initialBuildingCount: number;
  maxBuildings: number;
  buildingGrowthIntervalSec: number;
  buildingMinSpacing: number; // tiles
}

export const DEFAULT_MAP_CONFIG: MapConfig = {
  width: 96,
  height: 96,
  tileSize: 2, // world units
  waterLevel: 0.34,
  sandLevel: 0.39,
  snowLevel: 0.82,
  rockLevel: 0.68,
  maxElevation: 10,
  noiseScale: 0.055,
  noiseOctaves: 5,
  noisePersistence: 0.5,
  noiseLacunarity: 2.05,
  islandFalloff: 0.55,
  minBuildableSlope: 1.5,
  initialUnlockedRadius: 14,
  initialBuildingCount: 8,
  maxBuildings: 80,
  buildingGrowthIntervalSec: 45,
  buildingMinSpacing: 3,
};
