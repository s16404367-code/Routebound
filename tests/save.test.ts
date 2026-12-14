import { describe, it, expect } from 'vitest';
import { exportSave, importSave, isValidSavePayload, saveGame, loadGame, SAVE_KEY, type SavePayloadV1 } from '../src/persistence/save';
import { MemoryStorageAdapter } from '../src/persistence/storage';

function makePayload(): SavePayloadV1 {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    mode: 'road',
    difficulty: 'easy',
    money: 1234,
    selectedTier: 2,
    clock: { simTime: 10, speed: 2, paused: false, accumulator: 0.1 },
    map: {
      seed: 42, seedLabel: 'test-42', width: 4, height: 4, tileSize: 2, waterLevel: 0.9,
      tiles: Array.from({length:16}, (_,i)=>({x:i%4,y:Math.floor(i/4),elevation:1,terrain:'grass',waterDepth:0,walkable:true,buildable:true,unlocked:true,roadId:null,railId:null,buildingId:null,slope:0})),
      buildings: [], nextBuildingId: 1, unlockedRadius: 10, mode:'road', difficulty:'easy', tick: 5,
    } as any,
    roads: [],
    rails: [],
    seaRoutes: [],
    traffic: { trips: [], vehicles: [], nextTripId: 1, nextVehicleId: 1, spawnAccumulator: 0, totalEarned: 0, completedTrips: 0, failedTrips: 0, signalTime: 0 },
    trains: { trains: [], trips: [], nextId: 1, spawnAccum: 0, completed: 0, failed: 0, totalEarned: 0, signalTime: 0 },
    ships: { ships: [], nextId: 1, spawnAccum: 0, completed: 0, totalEarned: 0 },
  };
}

describe('save/load', () => {
  it('round-trips a save payload through export/import', () => {
    const payload = makePayload();
    const text = exportSave(payload);
    const res = importSave(text);
    expect(res.error).toBeUndefined();
    expect(res.payload).not.toBeNull();
    expect(res.payload?.money).toBe(1234);
    expect(res.payload?.map.seedLabel).toBe('test-42');
    expect(res.payload?.roads).toEqual([]);
  });

  it('rejects corrupted/invalid save data', () => {
    const bad = importSave('{not json');
    expect(bad.payload).toBeNull();
    expect(bad.error).toBeTruthy();

    const bad2 = importSave(JSON.stringify({ version: 999, foo: 'bar' }));
    expect(bad2.payload).toBeNull();
    expect(bad2.error).toBeTruthy();
  });

  it('stores and loads from storage adapter; corrupted storage is reported', async () => {
    const storage = new MemoryStorageAdapter();
    const payload = makePayload();
    await saveGame(storage, payload);
    const loaded = await loadGame(storage);
    expect(loaded.error).toBeUndefined();
    expect(loaded.payload?.money).toBe(1234);

    await storage.set(SAVE_KEY, '{broken');
    const corrupted = await loadGame(storage);
    expect(corrupted.payload).toBeNull();
    expect(corrupted.error).toMatch(/corrupted/i);
  });

  it('validates save payload shape', () => {
    expect(isValidSavePayload(makePayload())).toBe(true);
    expect(isValidSavePayload(null)).toBe(false);
    expect(isValidSavePayload({})).toBe(false);
  });
});
