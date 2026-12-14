import { describe, expect, it } from 'vitest';
import { DIFFICULTY_CONFIGS } from '../src/content/difficulty';

describe('difficulty configs', () => {
  it('defines easy, medium, hard with materially different values', () => {
    const easy = DIFFICULTY_CONFIGS.easy;
    const medium = DIFFICULTY_CONFIGS.medium;
    const hard = DIFFICULTY_CONFIGS.hard;

    expect(easy.startingMoney).toBeGreaterThan(medium.startingMoney);
    expect(medium.startingMoney).toBeGreaterThan(hard.startingMoney);

    expect(easy.startingTerritoryRadius).toBeGreaterThan(hard.startingTerritoryRadius);
    expect(easy.demandGrowthRate).toBeLessThan(medium.demandGrowthRate);
    expect(medium.demandGrowthRate).toBeLessThan(hard.demandGrowthRate);

    expect(easy.constructionCostMultiplier).toBeLessThan(hard.constructionCostMultiplier);
    expect(easy.maintenanceMultiplier).toBeLessThan(hard.maintenanceMultiplier);
    expect(easy.congestionTolerance).toBeGreaterThan(hard.congestionTolerance);
    expect(easy.baseTripReward).toBeGreaterThan(hard.baseTripReward);
    expect(easy.vehicleSpawnIntervalSec).toBeGreaterThan(hard.vehicleSpawnIntervalSec);
  });
});
