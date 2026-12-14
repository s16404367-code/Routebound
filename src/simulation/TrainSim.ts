import type { WorldMap, Building } from '../world/types';
import type { RailNetwork } from '../network/rail/RailNetwork';
import { findRailPath } from '../network/rail/pathfinding';
import { railKey } from '../network/rail/RailNetwork';
import type { RailPathNode } from '../network/rail/types';
import { createRng, type Rng } from '../utils/rng';

export interface TrainTrip {
  id: string;
  originStationId: string;
  destStationId: string;
  reward: number;
  state: 'active' | 'completed' | 'failed';
}

export interface Train {
  id: string;
  tripId: string;
  path: RailPathNode[];
  pathIndex: number;
  progress: number;
  speedTilesPerSec: number;
  waitTime: number;
  state: 'moving' | 'waiting' | 'arrived' | 'stuck';
  tileX: number;
  tileY: number;
  worldX: number;
  worldZ: number;
  color: number;
}

export interface TrainEvent {
  type: 'train_completed' | 'train_failed';
  message: string;
  moneyDelta?: number;
}

export interface TrainStats {
  activeTrains: number;
  completed: number;
  failed: number;
  totalEarned: number;
}

export class TrainSim {
  readonly trains: Train[] = [];
  readonly trips: TrainTrip[] = [];
  private rng: Rng;
  private nextId = 1;
  private spawnAccum = 0;
  private completed = 0;
  private failed = 0;
  private totalEarned = 0;
  private events: TrainEvent[] = [];
  private occupancy = new Map<string, string>(); // railKey -> trainId
  private signalTime = 0;

  constructor(seed: number | string) {
    this.rng = createRng(typeof seed === 'number' ? seed ^ 0x13579bdf : `${seed}-trains`);
  }

  reset(seed: number | string): void {
    this.trains.length = 0;
    this.trips.length = 0;
    this.rng = createRng(typeof seed === 'number' ? seed ^ 0x13579bdf : `${seed}-trains`);
    this.nextId = 1;
    this.spawnAccum = 0;
    this.completed = 0;
    this.failed = 0;
    this.totalEarned = 0;
    this.events = [];
    this.occupancy.clear();
    this.signalTime = 0;
  }

  drainEvents(): TrainEvent[] {
    const out = this.events.slice();
    this.events = [];
    return out;
  }

  getStats(): TrainStats {
    return {
      activeTrains: this.trains.filter(t => t.state === 'moving' || t.state === 'waiting').length,
      completed: this.completed,
      failed: this.failed,
      totalEarned: this.totalEarned,
    };
  }

  tick(dt: number, map: WorldMap, rail: RailNetwork): void {
    this.signalTime += dt;
    this.spawnAccum += dt;
    this.rebuildOccupancy();

    if (this.spawnAccum >= 10) {
      this.spawnAccum = 0;
      this.trySpawnTrain(map, rail);
    }

    for (const t of this.trains) {
      if (t.state === 'arrived' || t.state === 'stuck') continue;
      this.moveTrain(t, dt, rail);
    }

    this.cleanup();
  }

  private rebuildOccupancy(): void {
    this.occupancy.clear();
    for (const t of this.trains) {
      if (t.state === 'arrived' || t.state === 'stuck') continue;
      this.occupancy.set(railKey(Math.round(t.tileX), Math.round(t.tileY)), t.id);
    }
  }

  private isOccupiedByOther(x: number, y: number, trainId: string): boolean {
    const owner = this.occupancy.get(railKey(x, y));
    return owner !== undefined && owner !== trainId;
  }

  private getStations(map: WorldMap): Building[] {
    return map.buildings.filter(b => b.active && (b.kind === 'passenger_station' || b.kind === 'freight_station'));
  }

  private trySpawnTrain(map: WorldMap, rail: RailNetwork): void {
    const stations = this.getStations(map).filter(s => rail.isBuildingConnected(map, s));
    if (stations.length < 2) return;
    const active = this.trips.filter(t => t.state === 'active').length;
    if (active >= 4) return;

    const origin = this.rng.pick(stations);
    let destPool = stations.filter(s => s.id !== origin.id);
    if (destPool.length === 0) return;
    const dest = this.rng.pick(destPool);

    const o = rail.getTrackAdjacentToBuildingAccess(map, origin);
    const d = rail.getTrackAdjacentToBuildingAccess(map, dest);
    if (!o || !d) return;

    const path = findRailPath(rail, map, o.x, o.y, d.x, d.y);
    const id = `train_${this.nextId++}`;
    if (!path || path.nodes.length < 2) {
      this.trips.push({ id: `tt_${id}`, originStationId: origin.id, destStationId: dest.id, reward: 0, state: 'failed' });
      this.failed++;
      this.events.push({ type: 'train_failed', message: `Train could not find a rail route (${origin.name} → ${dest.name}).` });
      return;
    }

    // block occupancy: don't spawn onto occupied tile
    if (this.isOccupiedByOther(path.nodes[0].x, path.nodes[0].y, '')) return;

    const reward = Math.round(35 + path.length * 4);
    const trip: TrainTrip = { id: `tt_${id}`, originStationId: origin.id, destStationId: dest.id, reward, state: 'active' };
    this.trips.push(trip);
    const train: Train = {
      id,
      tripId: trip.id,
      path: path.nodes,
      pathIndex: 0,
      progress: 0,
      speedTilesPerSec: 1.2,
      waitTime: 0,
      state: 'moving',
      tileX: path.nodes[0].x,
      tileY: path.nodes[0].y,
      worldX: path.nodes[0].x,
      worldZ: path.nodes[0].y,
      color: 0x6aa7ff,
    };
    this.trains.push(train);
    this.occupancy.set(railKey(train.tileX, train.tileY), train.id);
  }

  private moveTrain(t: Train, dt: number, rail: RailNetwork): void {
    if (t.pathIndex >= t.path.length - 1) { t.state = 'arrived'; return; }
    const current = t.path[t.pathIndex];
    const next = t.path[t.pathIndex + 1];

    // signal check at current tile
    const currentTile = rail.get(current.x, current.y);
    if (currentTile?.signal?.enabled) {
      // simple 4s red/green (red when phase==1)
      const phase = Math.floor(this.signalTime / 4) % 2;
      if (phase === 1 && t.progress < 0.05) {
        t.state = 'waiting';
        t.waitTime += dt;
        if (t.waitTime > 60) t.state = 'stuck';
        return;
      }
    }

    // block occupancy: reserve next tile before entering
    if (t.progress < 0.05) {
      if (this.isOccupiedByOther(next.x, next.y, t.id)) {
        t.state = 'waiting';
        t.waitTime += dt;
        if (t.waitTime > 60) t.state = 'stuck';
        return;
      }
      // reserve next tile
      this.occupancy.set(railKey(next.x, next.y), t.id);
    }

    t.state = 'moving';
    t.waitTime = 0;
    t.progress += t.speedTilesPerSec * dt;
    t.worldX = current.x + (next.x - current.x) * Math.min(1, t.progress);
    t.worldZ = current.y + (next.y - current.y) * Math.min(1, t.progress);
    t.tileX = t.worldX;
    t.tileY = t.worldZ;

    if (t.progress >= 1) {
      // free old tile (unless another train reserved it, which shouldn't happen)
      const oldKey = railKey(current.x, current.y);
      if (this.occupancy.get(oldKey) === t.id) this.occupancy.delete(oldKey);
      t.progress = 0;
      t.pathIndex++;
      t.worldX = next.x; t.worldZ = next.y; t.tileX = next.x; t.tileY = next.y;
      this.occupancy.set(railKey(next.x, next.y), t.id);
      if (t.pathIndex >= t.path.length - 1) {
        // arriving: release destination tile
        this.occupancy.delete(railKey(next.x, next.y));
        t.state = 'arrived';
      }
    }
  }

  private cleanup(): void {
    for (const t of this.trains) {
      if (t.state !== 'arrived' && t.state !== 'stuck') continue;
      const trip = this.trips.find(tr => tr.id === t.tripId);
      if (!trip || trip.state !== 'active') continue;
      if (t.state === 'arrived') {
        trip.state = 'completed';
        this.completed++;
        this.totalEarned += trip.reward;
        this.events.push({ type: 'train_completed', message: `Train delivery completed (+$${trip.reward}).`, moneyDelta: trip.reward });
      } else {
        trip.state = 'failed';
        this.failed++;
        this.events.push({ type: 'train_failed', message: 'Train stuck / blocked.' });
      }
    }
    const alive = this.trains.filter(t => t.state !== 'arrived' && t.state !== 'stuck');
    this.trains.length = 0;
    this.trains.push(...alive);
  }

  forceSpawn(map: WorldMap, rail: RailNetwork): void { this.trySpawnTrain(map, rail); }
  getTotalEarned(): number { return this.totalEarned; }
  getCompleted(): number { return this.completed; }
}
