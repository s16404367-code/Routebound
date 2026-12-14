import { getDifficulty, type DifficultyConfig } from '../content/difficulty';
import { getRoadTier } from '../content/roadTiers';
import type { WorldMap, Building } from '../world/types';
import type { RoadNetwork } from '../network/road/RoadNetwork';
import { findRoadPath } from '../network/road/pathfinding';
import type { RoadDir, RoadPathNode, RoadTile } from '../network/road/types';
import { DIR_VECTORS } from '../network/road/types';
import { roadKey } from '../network/road/RoadNetwork';
import { createRng, type Rng } from '../utils/rng';

export type TripKind = 'passenger' | 'cargo';
export type TripState = 'waiting' | 'active' | 'completed' | 'failed';
export type VehicleState = 'moving' | 'waiting' | 'arrived' | 'stuck';

export interface Trip {
  id: string;
  kind: TripKind;
  originBuildingId: string;
  destBuildingId: string;
  state: TripState;
  reward: number;
  createdAt: number;
  path: RoadPathNode[] | null;
  vehicleId: string | null;
  failReason?: string;
}

export interface Vehicle {
  id: string;
  tripId: string;
  kind: 'car' | 'truck';
  path: RoadPathNode[];
  pathIndex: number; // index of current node
  progress: number; // 0..1 toward next node
  speedTilesPerSec: number;
  waitTime: number;
  state: VehicleState;
  color: number;
  // render position in tile coords
  tileX: number;
  tileY: number;
  worldX: number;
  worldZ: number;
  dir: RoadDir | null;
}

export interface TrafficStats {
  activeTrips: number;
  completedTrips: number;
  failedTrips: number;
  activeVehicles: number;
  totalEarned: number;
  congestion: number; // 0..1
}

export interface SimEvent {
  type: 'trip_completed' | 'trip_failed' | 'no_route' | 'spawn';
  message: string;
  moneyDelta?: number;
}

export class TrafficSim {
  readonly trips: Trip[] = [];
  readonly vehicles: Vehicle[] = [];
  private nextTripId = 1;
  private nextVehicleId = 1;
  private spawnAccumulator = 0;
  private demandAccumulators: Map<string, number> = new Map();
  private rng: Rng;
  private diff: DifficultyConfig;
  private totalEarned = 0;
  private completedTrips = 0;
  private failedTrips = 0;
  private recentEvents: SimEvent[] = [];
  // per-tile occupancy (how many vehicles currently on that road tile)
  private occupancy: Map<string, number> = new Map();

  constructor(seed: number | string, difficulty: DifficultyConfig) {
    this.rng = createRng(typeof seed === 'number' ? seed ^ 0x5555aaaa : `${seed}-traffic`);
    this.diff = difficulty;
  }

  reset(seed: number | string, difficulty: DifficultyConfig): void {
    this.trips.length = 0;
    this.vehicles.length = 0;
    this.nextTripId = 1;
    this.nextVehicleId = 1;
    this.spawnAccumulator = 0;
    this.demandAccumulators.clear();
    this.rng = createRng(typeof seed === 'number' ? seed ^ 0x5555aaaa : `${seed}-traffic`);
    this.diff = difficulty;
    this.totalEarned = 0;
    this.completedTrips = 0;
    this.failedTrips = 0;
    this.recentEvents = [];
    this.occupancy.clear();
  }

  drainEvents(): SimEvent[] {
    const out = this.recentEvents.slice();
    this.recentEvents = [];
    return out;
  }

  getStats(): TrafficStats {
    const activeVehicles = this.vehicles.filter((v) => v.state === 'moving' || v.state === 'waiting').length;
    const waiting = this.vehicles.filter((v) => v.state === 'waiting').length;
    return {
      activeTrips: this.trips.filter((t) => t.state === 'active' || t.state === 'waiting').length,
      completedTrips: this.completedTrips,
      failedTrips: this.failedTrips,
      activeVehicles,
      totalEarned: this.totalEarned,
      congestion: activeVehicles > 0 ? Math.min(1, waiting / activeVehicles) : 0,
    };
  }

  /** Main simulation tick. dt in seconds (simulation seconds). */
  tick(dt: number, map: WorldMap, net: RoadNetwork): void {
    this._signalTime += dt;
    this.spawnAccumulator += dt;
    this.rebuildOccupancy();
    this.decayBuildingPressure(dt, map);

    // Generate demand / spawn trips periodically
    const spawnInterval = Math.max(2, this.diff.vehicleSpawnIntervalSec);
    while (this.spawnAccumulator >= spawnInterval) {
      this.spawnAccumulator -= spawnInterval;
      this.trySpawnTrip(map, net);
    }

    // Move vehicles
    for (const v of this.vehicles) {
      if (v.state === 'arrived' || v.state === 'stuck') continue;
      this.moveVehicle(v, dt, map, net);
    }

    // Cleanup arrived/stuck vehicles and finalize trips
    this.cleanupVehicles(map);
  }

  private rebuildOccupancy(): void {
    this.occupancy.clear();
    for (const v of this.vehicles) {
      if (v.state === 'arrived' || v.state === 'stuck') continue;
      const k = roadKey(Math.round(v.tileX), Math.round(v.tileY));
      this.occupancy.set(k, (this.occupancy.get(k) ?? 0) + 1);
    }
  }

  private getOccupancy(x: number, y: number): number {
    return this.occupancy.get(roadKey(x, y)) ?? 0;
  }

  private tileCapacity(net: RoadNetwork, x: number, y: number): number {
    const road = net.get(x, y);
    if (!road) return 0;
    const tier = getRoadTier(road.tier);
    // Simple capacity: 1 vehicle per lane at minimum 1, scaled down a bit
    return Math.max(1, Math.ceil(tier.lanes * 0.75));
  }

  private trySpawnTrip(map: WorldMap, net: RoadNetwork): void {
    const active = this.trips.filter((t) => t.state === 'active' || t.state === 'waiting').length;
    if (active >= this.diff.maxActiveTrips) return;

    // Pick origin building with demand
    const candidates = map.buildings.filter((b) => b.active && net.isBuildingConnected(map, b));
    if (candidates.length < 2) return;

    // Weighted pick: industrial/residential produce more
    const origin = this.pickOrigin(candidates);
    if (!origin) return;

    const kind: TripKind = origin.kind === 'industrial' ? 'cargo' : 'passenger';
    const dest = this.pickDestination(origin, candidates, kind);
    if (!dest) return;

    const originRoad = net.getRoadAdjacentToBuildingAccess(map, origin);
    const destRoad = net.getRoadAdjacentToBuildingAccess(map, dest);
    if (!originRoad || !destRoad) return;

    const path = findRoadPath(net, map, originRoad.x, originRoad.y, destRoad.x, destRoad.y);
    const tripId = `t_${this.nextTripId++}`;

    if (!path || path.nodes.length < 1) {
      const trip: Trip = {
        id: tripId,
        kind,
        originBuildingId: origin.id,
        destBuildingId: dest.id,
        state: 'failed',
        reward: 0,
        createdAt: map.tick,
        path: null,
        vehicleId: null,
        failReason: 'No route',
      };
      this.trips.push(trip);
      this.failedTrips++;
      this.recentEvents.push({ type: 'no_route', message: `No route: ${origin.name} → ${dest.name}` });
      return;
    }

    // Reward based on distance
    const distance = path.length;
    const base = this.diff.baseTripReward;
    const reward = Math.round(base + distance * 2.2 + (kind === 'cargo' ? 10 : 0));

    const trip: Trip = {
      id: tripId,
      kind,
      originBuildingId: origin.id,
      destBuildingId: dest.id,
      state: 'active',
      reward,
      createdAt: map.tick,
      path: path.nodes,
      vehicleId: null,
    };
    this.trips.push(trip);

    // Add a bit of demand pressure to origin
    origin.storage = Math.min(origin.capacity * 2, origin.storage + 0.6);

    // Spawn vehicle
    this.spawnVehicle(trip, path.nodes, net);
  }

  private pickOrigin(candidates: Building[]): Building | null {
    // Prefer industrial and residential as origins
    const weighted: Building[] = [];
    for (const b of candidates) {
      const w = b.kind === 'industrial' ? 3 : b.kind === 'residential' ? 2 : 1;
      for (let i = 0; i < w; i++) weighted.push(b);
    }
    if (weighted.length === 0) return null;
    return this.rng.pick(weighted);
  }

  private pickDestination(origin: Building, candidates: Building[], kind: TripKind): Building | null {
    let pool = candidates.filter((b) => b.id !== origin.id);
    if (kind === 'cargo') {
      const commercial = pool.filter((b) => b.kind === 'commercial');
      if (commercial.length > 0) pool = commercial;
    } else {
      // passengers prefer commercial, but can also go to other residential/industrial
      const commercial = pool.filter((b) => b.kind === 'commercial');
      if (commercial.length > 0 && this.rng.chance(0.75)) pool = commercial;
    }
    if (pool.length === 0) return null;
    return this.rng.pick(pool);
  }

  private spawnVehicle(trip: Trip, path: RoadPathNode[], net: RoadNetwork): void {
    const id = `v_${this.nextVehicleId++}`;
    const start = path[0];
    const road = net.get(start.x, start.y);
    const tier = road ? getRoadTier(road.tier) : getRoadTier(0);
    const speedKph = Math.min(tier.speedLimitKph, net.speedLimitKph(start.x, start.y) || tier.speedLimitKph);
    // Convert kph to tiles/sec. tileSize is 2 world units ~ 20m in our abstraction => 1 tile = 20m
    // But simpler: tune for gameplay. 1 tile = 1 unit of distance in sim.
    const tilesPerSec = Math.max(0.3, (speedKph / 36)); // 36 kph = 1 tile/sec roughly (tuned for feel)

    const vehicle: Vehicle = {
      id,
      tripId: trip.id,
      kind: trip.kind === 'cargo' ? 'truck' : 'car',
      path: path.map((p) => ({ ...p })),
      pathIndex: 0,
      progress: 0,
      speedTilesPerSec: tilesPerSec,
      waitTime: 0,
      state: 'moving',
      color: trip.kind === 'cargo' ? this.rng.pick([0xd48a3a, 0xc76a2f, 0xb85d3a]) : this.rng.pick([0x4aa7d8, 0x5bc28e, 0xe07a6a, 0xf0c45a, 0x8a7ad8]),
      tileX: start.x,
      tileY: start.y,
      worldX: start.x,
      worldZ: start.y,
      dir: null,
    };
    trip.vehicleId = id;
    this.vehicles.push(vehicle);
    this.recentEvents.push({ type: 'spawn', message: `Vehicle departed for ${trip.kind} delivery.` });
  }

  private moveVehicle(v: Vehicle, dt: number, map: WorldMap, net: RoadNetwork): void {
    if (v.path.length === 0) {
      v.state = 'arrived';
      return;
    }
    if (v.pathIndex >= v.path.length - 1) {
      v.state = 'arrived';
      return;
    }

    const current = v.path[v.pathIndex];
    const next = v.path[v.pathIndex + 1];

    // Determine direction
    const dx = next.x - current.x;
    const dy = next.y - current.y;
    const dir = this.dirFromDelta(dx, dy);
    v.dir = dir;

    // Check signal/stop at current tile before entering next
    if (v.progress < 0.05) {
      const currentRoad = net.get(current.x, current.y);
      if (currentRoad && this.shouldWaitAt(currentRoad, dir, v, dt)) {
        v.state = 'waiting';
        v.waitTime += dt;
        // stuck detection
        if (v.waitTime > 60) {
          v.state = 'stuck';
        }
        this.updateVehicleWorldPos(v, current, next);
        return;
      }
      // Capacity check on next tile
      const cap = this.tileCapacity(net, next.x, next.y);
      const occ = this.getOccupancy(next.x, next.y);
      if (occ >= cap && !(next.x === v.path[v.path.length - 1].x && next.y === v.path[v.path.length - 1].y)) {
        v.state = 'waiting';
        v.waitTime += dt;
        if (v.waitTime > 60) {
          v.state = 'stuck';
        }
        this.updateVehicleWorldPos(v, current, next);
        return;
      }
      // Passed checks: reset wait timer (for stop/yield)
      v.waitTime = 0;
    }

    v.state = 'moving';

    // Speed based on next tile's road
    const road = net.get(next.x, next.y) ?? net.get(current.x, current.y);
    let speedKph = 30;
    if (road) {
      const tier = getRoadTier(road.tier);
      speedKph = Math.min(tier.speedLimitKph, net.speedLimitKph(road.x, road.y) || tier.speedLimitKph);
    }
    // traffic slowdown based on occupancy
    const occ = this.getOccupancy(next.x, next.y);
    const cap = Math.max(1, this.tileCapacity(net, next.x, next.y));
    const congestionFactor = Math.max(0.25, 1 - (occ / (cap * 3)) * 0.6);
    const tilesPerSec = Math.max(0.2, (speedKph / 36) * congestionFactor);
    v.speedTilesPerSec = tilesPerSec;

    v.progress += tilesPerSec * dt;

    // Update occupancy hint as we move
    this.updateVehicleWorldPos(v, current, next);

    if (v.progress >= 1) {
      v.progress = 0;
      v.pathIndex++;
      v.tileX = next.x;
      v.tileY = next.y;
      v.waitTime = 0; // reset when entering new tile
      // snap
      v.worldX = next.x;
      v.worldZ = next.y;
      if (v.pathIndex >= v.path.length - 1) {
        v.state = 'arrived';
      }
    }
  }

  private updateVehicleWorldPos(v: Vehicle, current: RoadPathNode, next: RoadPathNode): void {
    const t = Math.max(0, Math.min(1, v.progress));
    v.worldX = current.x + (next.x - current.x) * t;
    v.worldZ = current.y + (next.y - current.y) * t;
    v.tileX = current.x + (next.x - current.x) * t;
    v.tileY = current.y + (next.y - current.y) * t;
  }

  private dirFromDelta(dx: number, dy: number): RoadDir | null {
    if (dx === 1 && dy === 0) return 'E';
    if (dx === -1 && dy === 0) return 'W';
    if (dx === 0 && dy === 1) return 'S';
    if (dx === 0 && dy === -1) return 'N';
    return null;
  }

  private shouldWaitAt(road: RoadTile, dir: RoadDir | null, v: Vehicle, _dt: number): boolean {
    // Stop sign: wait 1.2 seconds
    if (road.stopSign && v.waitTime < 1.2) return true;

    // Yield sign: wait 0.4 seconds (simplified)
    if (road.yieldSign && v.waitTime < 0.4) return true;

    // Traffic signal
    if (road.signal && road.signal.enabled && dir) {
      // Determine if this direction gets green in current phase
      const phase = this.signalPhase(road.signal);
      const isNS = dir === 'N' || dir === 'S';
      const isEW = dir === 'E' || dir === 'W';
      if (phase === 'NS' && isEW) return true;
      if (phase === 'EW' && isNS) return true;
    }

    return false;
  }

  private signalPhase(signal: { phaseDurationSec: number; startPhase: 0 | 1 }): 'NS' | 'EW' {
    // Use global sim-ish time approximation based on total ticks processed.
    // But we don't have sim time here. Use performance-like counter via spawnAccumulator+completed? 
    // Better: use an internal clock.
    return this._signalPhaseNow(signal);
  }

  private _signalTime = 0;

  private _signalPhaseNow(signal: { phaseDurationSec: number; startPhase: 0 | 1 }): 'NS' | 'EW' {
    const dur = Math.max(2, signal.phaseDurationSec);
    const cycle = dur * 2;
    const t = (this._signalTime + (signal.startPhase === 1 ? dur : 0)) % cycle;
    return t < dur ? 'NS' : 'EW';
  }

  /** Call once per sim tick to advance internal signal clock. */
  advanceSignalClock(dt: number): void {
    this._signalTime += dt;
  }

  private decayBuildingPressure(dt: number, map: WorldMap): void {
    // Slowly decay storage/overload so the system recovers when serviced.
    const decay = dt * 0.08;
    for (const b of map.buildings) {
      if (b.storage > 0) b.storage = Math.max(0, b.storage - decay);
      const ratio = b.capacity > 0 ? b.storage / b.capacity : 0;
      const targetOverload = Math.max(0, Math.min(1, (ratio - 0.8) / 0.8));
      // ease toward target
      b.overload += (targetOverload - b.overload) * Math.min(1, dt * 0.5);
      b.overload = Math.max(0, Math.min(1, b.overload));
    }
  }

  private cleanupVehicles(map?: WorldMap): void {
    for (const v of this.vehicles) {
      if (v.state !== 'arrived' && v.state !== 'stuck') continue;
      const trip = this.trips.find((t) => t.id === v.tripId);
      if (!trip) continue;
      if (trip.state === 'completed' || trip.state === 'failed') continue;

      if (v.state === 'arrived') {
        // Building capacity / overload effect
        let reward = trip.reward;
        if (map) {
          const dest = map.buildings.find((b) => b.id === trip.destBuildingId);
          if (dest) {
            dest.storage = Math.min(dest.capacity * 2, dest.storage + 1);
            const overloadRatio = dest.capacity > 0 ? dest.storage / dest.capacity : 0;
            if (overloadRatio > 1.25) {
              // Overloaded destination: reduced reward
              reward = Math.max(5, Math.round(reward * 0.45));
              dest.overload = Math.min(1, Math.max(dest.overload, 0.8));
              this.recentEvents.push({ type: 'trip_completed', message: `Delivery completed but destination overloaded (+$${reward}).`, moneyDelta: reward });
            } else {
              this.recentEvents.push({ type: 'trip_completed', message: `Delivery completed (+$${reward})`, moneyDelta: reward });
            }
          } else {
            this.recentEvents.push({ type: 'trip_completed', message: `Delivery completed (+$${reward})`, moneyDelta: reward });
          }
        } else {
          this.recentEvents.push({ type: 'trip_completed', message: `Delivery completed (+$${reward})`, moneyDelta: reward });
        }
        trip.state = 'completed';
        this.completedTrips++;
        this.totalEarned += reward;
      } else {
        trip.state = 'failed';
        trip.failReason = 'Vehicle stuck';
        this.failedTrips++;
        this.recentEvents.push({ type: 'trip_failed', message: `Trip failed: vehicle stuck.` });
      }
    }

    // Remove finished vehicles (keep last few for debug not necessary)
    const alive: Vehicle[] = [];
    for (const v of this.vehicles) {
      if (v.state === 'arrived' || v.state === 'stuck') continue;
      alive.push(v);
    }
    this.vehicles.length = 0;
    this.vehicles.push(...alive);
  }

  /** For tests: force spawn attempt now. */
  forceSpawn(map: WorldMap, net: RoadNetwork): void {
    this.trySpawnTrip(map, net);
  }

  getOccupancyAt(x: number, y: number): number {
    return this.getOccupancy(x, y);
  }

  getCapacityAt(net: RoadNetwork, x: number, y: number): number {
    return this.tileCapacity(net, x, y);
  }

  /** Expose for testing */
  getTotalEarned(): number { return this.totalEarned; }
  getCompletedTrips(): number { return this.completedTrips; }
  getFailedTrips(): number { return this.failedTrips; }
}
