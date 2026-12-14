import type { DifficultyId } from '../content/difficulty';
import type { GameMode } from '../content/types';
import type { WorldMap } from '../world/types';
import type { RoadTile } from '../network/road/types';
import type { RailTile } from '../network/rail/types';
import type { SeaRoute } from '../network/sea/types';
import type { SimSpeed } from '../simulation/Clock';
import type { StorageAdapter } from './storage';

export const SAVE_KEY = 'routebound_save_v1';
export const SAVE_VERSION = 1;

export interface SavePayloadV1 {
  version: 1;
  savedAt: string;
  mode: GameMode;
  difficulty: DifficultyId;
  money: number;
  selectedTier: number;
  clock: { simTime: number; speed: SimSpeed; paused: boolean; accumulator: number };
  map: WorldMap;
  roads: RoadTile[];
  rails: RailTile[];
  seaRoutes: SeaRoute[];
  traffic: {
    trips: any[];
    vehicles: any[];
    nextTripId: number;
    nextVehicleId: number;
    spawnAccumulator: number;
    totalEarned: number;
    completedTrips: number;
    failedTrips: number;
    signalTime: number;
  };
  trains: {
    trains: any[];
    trips: any[];
    nextId: number;
    spawnAccum: number;
    completed: number;
    failed: number;
    totalEarned: number;
    signalTime: number;
  };
  ships: {
    ships: any[];
    nextId: number;
    spawnAccum: number;
    completed: number;
    totalEarned: number;
  };
}

export type SavePayload = SavePayloadV1;

export function isValidSavePayload(x: any): x is SavePayloadV1 {
  return !!x && typeof x === 'object'
    && x.version === 1
    && typeof x.savedAt === 'string'
    && (x.mode === 'road' || x.mode === 'multimodal')
    && typeof x.difficulty === 'string'
    && typeof x.money === 'number'
    && x.map && typeof x.map === 'object'
    && Array.isArray(x.map.tiles)
    && Array.isArray(x.map.buildings)
    && Array.isArray(x.roads)
    && Array.isArray(x.rails)
    && Array.isArray(x.seaRoutes);
}

export async function saveGame(storage: StorageAdapter, payload: SavePayload): Promise<void> {
  const json = JSON.stringify(payload);
  await storage.set(SAVE_KEY, json);
}

export async function loadGame(storage: StorageAdapter): Promise<{ payload: SavePayload | null; error?: string }> {
  try {
    const raw = await storage.get(SAVE_KEY);
    if (!raw) return { payload: null };
    const parsed = JSON.parse(raw);
    if (!isValidSavePayload(parsed)) {
      return { payload: null, error: 'Save data is invalid or from an unsupported version.' };
    }
    return { payload: parsed };
  } catch (e) {
    return { payload: null, error: 'Save data is corrupted and could not be read.' };
  }
}

export async function clearSave(storage: StorageAdapter): Promise<void> {
  await storage.remove(SAVE_KEY);
}

export function exportSave(payload: SavePayload): string {
  return JSON.stringify(payload, null, 2);
}

export function importSave(text: string): { payload: SavePayload | null; error?: string } {
  try {
    const parsed = JSON.parse(text);
    if (!isValidSavePayload(parsed)) {
      return { payload: null, error: 'Imported file is not a valid ROUTEBOUND save.' };
    }
    return { payload: parsed };
  } catch {
    return { payload: null, error: 'Imported file is not valid JSON.' };
  }
}
