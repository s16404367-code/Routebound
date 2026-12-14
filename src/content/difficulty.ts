import type { GameMode } from './types';

export type DifficultyId = 'easy' | 'medium' | 'hard';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  description: string;
  startingMoney: number;
  startingTerritoryRadius: number; // in tiles from map center
  demandGrowthRate: number; // multiplier per minute
  baseTripReward: number;
  maintenanceMultiplier: number;
  constructionCostMultiplier: number;
  congestionTolerance: number; // higher = more forgiving
  vehicleSpawnIntervalSec: number;
  maxActiveTrips: number;
  buildableSlopeMax: number; // max elevation delta for road build (affects terrain difficulty)
  startingRoadTierUnlock: number; // index into ROAD_TIERS
  railUnlockCost: number;
  portUnlockCost: number;
}

export const DIFFICULTY_CONFIGS: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    description: 'Generous budget, calm growth, forgiving traffic. Good for learning the ropes.',
    startingMoney: 4200,
    startingTerritoryRadius: 18,
    demandGrowthRate: 0.55,
    baseTripReward: 28,
    maintenanceMultiplier: 0.6,
    constructionCostMultiplier: 0.8,
    congestionTolerance: 1.4,
    vehicleSpawnIntervalSec: 9,
    maxActiveTrips: 18,
    buildableSlopeMax: 2.2,
    startingRoadTierUnlock: 2, // up to paved local
    railUnlockCost: 1200,
    portUnlockCost: 1200,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    description: 'Balanced budget and demand. Planning matters.',
    startingMoney: 2800,
    startingTerritoryRadius: 14,
    demandGrowthRate: 1.0,
    baseTripReward: 22,
    maintenanceMultiplier: 1.0,
    constructionCostMultiplier: 1.0,
    congestionTolerance: 1.0,
    vehicleSpawnIntervalSec: 7,
    maxActiveTrips: 28,
    buildableSlopeMax: 1.7,
    startingRoadTierUnlock: 1, // up to dirt
    railUnlockCost: 1800,
    portUnlockCost: 1800,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    description: 'Tight budget, fast growth, rough terrain. Every junction counts.',
    startingMoney: 1800,
    startingTerritoryRadius: 10,
    demandGrowthRate: 1.45,
    baseTripReward: 18,
    maintenanceMultiplier: 1.35,
    constructionCostMultiplier: 1.2,
    congestionTolerance: 0.72,
    vehicleSpawnIntervalSec: 5,
    maxActiveTrips: 40,
    buildableSlopeMax: 1.2,
    startingRoadTierUnlock: 0, // gravel only
    railUnlockCost: 2600,
    portUnlockCost: 2600,
  },
};

export const DEFAULT_DIFFICULTY: DifficultyId = 'medium';

export function getDifficulty(id: DifficultyId): DifficultyConfig {
  return DIFFICULTY_CONFIGS[id];
}

export function isDifficultyId(value: string): value is DifficultyId {
  return value === 'easy' || value === 'medium' || value === 'hard';
}
