import type { WorldMap } from '../world/types';
import type { SeaNetwork } from '../network/sea/SeaNetwork';
import type { SeaRoute } from '../network/sea/types';
import { createRng, type Rng } from '../utils/rng';

export interface Ship {
  id: string;
  routeId: string;
  portAId: string;
  portBId: string;
  // progress along full route polyline in segments
  segmentIndex: number; // index in waypoints, moving toward segmentIndex+1
  progress: number; // 0..1
  speedTilesPerSec: number;
  direction: 1 | -1; // 1 = A->B, -1 = B->A
  worldX: number;
  worldZ: number;
  state: 'moving' | 'waiting';
  waitTime: number;
}

export interface ShipEvent {
  type: 'ship_arrived';
  message: string;
  moneyDelta: number;
}

export interface ShipStats {
  activeShips: number;
  completedDeliveries: number;
  totalEarned: number;
}

export class ShipSim {
  readonly ships: Ship[] = [];
  private rng: Rng;
  private nextId = 1;
  private spawnAccum = 0;
  private completed = 0;
  private totalEarned = 0;
  private events: ShipEvent[] = [];

  constructor(seed: number | string) {
    this.rng = createRng(typeof seed === 'number' ? seed ^ 0x33aa77cc : `${seed}-ships`);
  }

  reset(seed: number | string): void {
    this.ships.length = 0;
    this.rng = createRng(typeof seed === 'number' ? seed ^ 0x33aa77cc : `${seed}-ships`);
    this.nextId = 1;
    this.spawnAccum = 0;
    this.completed = 0;
    this.totalEarned = 0;
    this.events = [];
  }

  drainEvents(): ShipEvent[] {
    const out = this.events.slice();
    this.events = [];
    return out;
  }

  getStats(): ShipStats {
    return { activeShips: this.ships.length, completedDeliveries: this.completed, totalEarned: this.totalEarned };
  }

  tick(dt: number, map: WorldMap, sea: SeaNetwork): void {
    // remove ships whose route no longer exists
    const alive = this.ships.filter(s => sea.routes.some(r => r.id === s.routeId && r.active));
    this.ships.length = 0;
    this.ships.push(...alive);

    this.spawnAccum += dt;
    if (this.spawnAccum >= 8) {
      this.spawnAccum = 0;
      this.trySpawnShip(map, sea);
    }
    for (const ship of this.ships) {
      this.moveShip(ship, dt, sea);
    }
  }

  private trySpawnShip(map: WorldMap, sea: SeaNetwork): void {
    // one ship per route max for simplicity
    for (const route of sea.routes) {
      if (!route.active) continue;
      if (route.waypoints.length < 2) continue;
      if (this.ships.some(s => s.routeId === route.id)) continue;
      const a = map.buildings.find(b => b.id === route.portAId && b.kind === 'harbor');
      const b = map.buildings.find(b => b.id === route.portBId && b.kind === 'harbor');
      if (!a || !b) continue;
      // validate route still navigable
      const valid = sea.validateRoute(map, route.waypoints, route.portAId, route.portBId);
      if (!valid.ok) continue;

      const ship: Ship = {
        id: `ship_${this.nextId++}`,
        routeId: route.id,
        portAId: route.portAId,
        portBId: route.portBId,
        segmentIndex: 0,
        progress: 0,
        speedTilesPerSec: 0.8,
        direction: 1,
        worldX: route.waypoints[0].x,
        worldZ: route.waypoints[0].y,
        state: 'moving',
        waitTime: 0,
      };
      this.ships.push(ship);
    }
  }

  private moveShip(ship: Ship, dt: number, sea: SeaNetwork): void {
    const route = sea.routes.find(r => r.id === ship.routeId);
    if (!route || route.waypoints.length < 2) {
      // route removed; drop ship
      ship.state = 'waiting';
      return;
    }
    const wps = route.waypoints;
    if (ship.direction === 1) {
      const i = ship.segmentIndex;
      const nextIdx = i + 1;
      if (nextIdx >= wps.length) { this.arrive(ship, route); return; }
      this.advanceAlong(ship, dt, wps[i], wps[nextIdx], () => {
        ship.segmentIndex++;
        ship.progress = 0;
        if (ship.segmentIndex >= wps.length - 1) this.arrive(ship, route);
      });
    } else {
      const i = ship.segmentIndex;
      const nextIdx = i - 1;
      if (nextIdx < 0) { this.arrive(ship, route); return; }
      this.advanceAlong(ship, dt, wps[i], wps[nextIdx], () => {
        ship.segmentIndex--;
        ship.progress = 0;
        if (ship.segmentIndex <= 0) this.arrive(ship, route);
      });
    }
  }

  private advanceAlong(ship: Ship, dt: number, a: {x:number;y:number}, b: {x:number;y:number}, onDone: () => void): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.max(0.001, Math.sqrt(dx*dx + dy*dy));
    ship.progress += (ship.speedTilesPerSec * dt) / len;
    const t = Math.min(1, ship.progress);
    ship.worldX = a.x + dx * t;
    ship.worldZ = a.y + dy * t;
    if (ship.progress >= 1) onDone();
  }

  private arrive(ship: Ship, route: SeaRoute): void {
    // deliver and reverse
    const reward = Math.round(55 + route.waypoints.length * 6);
    this.completed++;
    this.totalEarned += reward;
    this.events.push({ type: 'ship_arrived', message: `Ship delivered cargo at harbour (+$${reward}).`, moneyDelta: reward });
    ship.direction = ship.direction === 1 ? -1 : 1;
    ship.progress = 0;
    ship.segmentIndex = ship.direction === 1 ? 0 : route.waypoints.length - 1;
    ship.waitTime = 0;
  }
}
