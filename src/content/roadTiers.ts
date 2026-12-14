export interface RoadTier {
  id: string;
  index: number; // 0..7
  name: string;
  shortName: string;
  color: number; // hex for rendering
  buildCostPerTile: number;
  upgradeCostPerTile: number; // cost to upgrade FROM previous tier to this tier
  maintenancePerTile: number;
  speedLimitKph: number;
  lanes: number; // total lanes (both directions for two-way; 1 for one-way single)
  capacityPerLane: number; // vehicles per minute (approx)
  minUnlockPopulation: number; // progression gate (0 = available from start)
  description: string;
}

export const ROAD_TIERS: RoadTier[] = [
  {
    id: 'gravel_track',
    index: 0,
    name: 'Gravel Track',
    shortName: 'Gravel',
    color: 0x9a8b74,
    buildCostPerTile: 12,
    upgradeCostPerTile: 0,
    maintenancePerTile: 0.1,
    speedLimitKph: 25,
    lanes: 1,
    capacityPerLane: 6,
    minUnlockPopulation: 0,
    description: 'Cheap and rough. Enough to get the first deliveries moving.',
  },
  {
    id: 'dirt_road',
    index: 1,
    name: 'Dirt Road',
    shortName: 'Dirt',
    color: 0xb08a5a,
    buildCostPerTile: 20,
    upgradeCostPerTile: 10,
    maintenancePerTile: 0.15,
    speedLimitKph: 35,
    lanes: 1,
    capacityPerLane: 8,
    minUnlockPopulation: 0,
    description: 'A modest step up. Still dusty, but faster.',
  },
  {
    id: 'paved_local',
    index: 2,
    name: 'Paved Local Road',
    shortName: 'Paved',
    color: 0x8f9498,
    buildCostPerTile: 35,
    upgradeCostPerTile: 18,
    maintenancePerTile: 0.25,
    speedLimitKph: 50,
    lanes: 2,
    capacityPerLane: 10,
    minUnlockPopulation: 20,
    description: 'Smooth local access with room for two-way traffic.',
  },
  {
    id: 'standard_two_lane',
    index: 3,
    name: 'Standard Two-Lane Road',
    shortName: '2-Lane',
    color: 0x6f767c,
    buildCostPerTile: 55,
    upgradeCostPerTile: 24,
    maintenancePerTile: 0.35,
    speedLimitKph: 60,
    lanes: 2,
    capacityPerLane: 14,
    minUnlockPopulation: 40,
    description: 'Reliable connector for growing neighbourhoods.',
  },
  {
    id: 'collector_road',
    index: 4,
    name: 'Collector Road',
    shortName: 'Collector',
    color: 0x5c636a,
    buildCostPerTile: 80,
    upgradeCostPerTile: 30,
    maintenancePerTile: 0.5,
    speedLimitKph: 70,
    lanes: 2,
    capacityPerLane: 18,
    minUnlockPopulation: 80,
    description: 'Gathers traffic from locals and feeds main routes.',
  },
  {
    id: 'arterial_road',
    index: 5,
    name: 'Arterial Road',
    shortName: 'Arterial',
    color: 0x4b5258,
    buildCostPerTile: 120,
    upgradeCostPerTile: 45,
    maintenancePerTile: 0.7,
    speedLimitKph: 80,
    lanes: 4,
    capacityPerLane: 20,
    minUnlockPopulation: 140,
    description: 'High-capacity corridor for busy districts.',
  },
  {
    id: 'four_lane_boulevard',
    index: 6,
    name: 'Four-Lane Boulevard',
    shortName: 'Boulevard',
    color: 0x3f4650,
    buildCostPerTile: 170,
    upgradeCostPerTile: 60,
    maintenancePerTile: 1.0,
    speedLimitKph: 90,
    lanes: 4,
    capacityPerLane: 26,
    minUnlockPopulation: 220,
    description: 'Wide, fast, and expensive. Handles serious flow.',
  },
  {
    id: 'highway',
    index: 7,
    name: 'Highway',
    shortName: 'Highway',
    color: 0x2f3742,
    buildCostPerTile: 260,
    upgradeCostPerTile: 95,
    maintenancePerTile: 1.5,
    speedLimitKph: 110,
    lanes: 4,
    capacityPerLane: 34,
    minUnlockPopulation: 320,
    description: 'The backbone of a big network. Built for volume and speed.',
  },
];

export function getRoadTier(index: number): RoadTier {
  const t = ROAD_TIERS[index];
  if (!t) throw new Error(`Unknown road tier index: ${index}`);
  return t;
}

export function getRoadTierById(id: string): RoadTier {
  const t = ROAD_TIERS.find((r) => r.id === id);
  if (!t) throw new Error(`Unknown road tier id: ${id}`);
  return t;
}
