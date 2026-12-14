import type { WorldMap, Building } from '../../world/types';
import { getTile, inBounds } from '../../world/generate';
import type { SeaRoute, SeaWaypoint, SeaRouteDraft } from './types';

export interface SeaValidation {
  ok: boolean;
  reason?: string;
}

export class SeaNetwork {
  readonly routes: SeaRoute[] = [];
  draft: SeaRouteDraft = { portAId: null, waypoints: [], portBId: null, selectedWaypointIndex: null };
  private nextId = 1;

  reset(): void {
    this.routes.length = 0;
    this.draft = { portAId: null, waypoints: [], portBId: null, selectedWaypointIndex: null };
    this.nextId = 1;
  }

  getHarbors(map: WorldMap): Building[] {
    return map.buildings.filter(b => b.kind === 'harbor' && b.active);
  }

  isHarbor(building: Building | null | undefined): boolean {
    return !!building && building.kind === 'harbor';
  }

  isWaterNavigable(map: WorldMap, x: number, y: number): boolean {
    if (!inBounds(map, x, y)) return false;
    const t = getTile(map, x, y)!;
    return t.waterDepth > 0.15; // shallow/deep water navigable, land not
  }

  isWaterOrCoast(map: WorldMap, x: number, y: number): boolean {
    if (!inBounds(map, x, y)) return false;
    const t = getTile(map, x, y)!;
    return t.waterDepth > 0;
  }

  validateWaypoint(map: WorldMap, x: number, y: number): SeaValidation {
    if (!inBounds(map, x, y)) return { ok: false, reason: 'Outside map bounds.' };
    const t = getTile(map, x, y)!;
    if (t.waterDepth <= 0) return { ok: false, reason: 'Waypoints must be placed on water.' };
    if (t.waterDepth <= 0.05) return { ok: false, reason: 'Water too shallow for shipping route.' };
    return { ok: true };
  }

  validateRoute(map: WorldMap, waypoints: SeaWaypoint[], portAId: string, portBId: string): SeaValidation {
    if (portAId === portBId) return { ok: false, reason: 'Route must connect two different harbours.' };
    if (waypoints.length < 2) return { ok: false, reason: 'Route needs at least two waypoints.' };
    const a = map.buildings.find(b => b.id === portAId);
    const b = map.buildings.find(b => b.id === portBId);
    if (!a || !b || a.kind !== 'harbor' || b.kind !== 'harbor') return { ok: false, reason: 'Route must start and end at a harbour.' };
    // Validate each waypoint and segment
    for (const wp of waypoints) {
      const v = this.validateWaypoint(map, wp.x, wp.y);
      if (!v.ok) return v;
    }
    for (let i = 0; i < waypoints.length - 1; i++) {
      const seg = this.validateSegment(map, waypoints[i], waypoints[i + 1]);
      if (!seg.ok) return seg;
    }
    return { ok: true };
  }

  validateSegment(map: WorldMap, a: SeaWaypoint, b: SeaWaypoint): SeaValidation {
    // sample along the segment
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.max(1, Math.ceil(dist * 3));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(a.x + dx * t);
      const y = Math.round(a.y + dy * t);
      if (!inBounds(map, x, y)) return { ok: false, reason: 'Route leaves map bounds.' };
      const tile = getTile(map, x, y)!;
      if (tile.waterDepth <= 0) return { ok: false, reason: 'Route crosses land. Move waypoints to stay in water.' };
    }
    return { ok: true };
  }

  startDraft(portId: string): void {
    this.draft = { portAId: portId, waypoints: [], portBId: null, selectedWaypointIndex: null };
  }

  clearDraft(): void {
    this.draft = { portAId: null, waypoints: [], portBId: null, selectedWaypointIndex: null };
  }

  addWaypoint(map: WorldMap, x: number, y: number): SeaValidation {
    const v = this.validateWaypoint(map, x, y);
    if (!v.ok) return v;
    this.draft.waypoints.push({ x, y });
    this.draft.selectedWaypointIndex = this.draft.waypoints.length - 1;
    return { ok: true };
  }

  selectWaypointNear(x: number, y: number, radius = 1.2): number | null {
    let best: number | null = null;
    let bestD = radius;
    for (let i = 0; i < this.draft.waypoints.length; i++) {
      const wp = this.draft.waypoints[i];
      const d = Math.sqrt((wp.x - x) ** 2 + (wp.y - y) ** 2);
      if (d <= bestD) { bestD = d; best = i; }
    }
    this.draft.selectedWaypointIndex = best;
    return best;
  }

  moveSelectedWaypoint(map: WorldMap, x: number, y: number): SeaValidation {
    const idx = this.draft.selectedWaypointIndex;
    if (idx === null || !this.draft.waypoints[idx]) return { ok: false, reason: 'No waypoint selected.' };
    const v = this.validateWaypoint(map, x, y);
    if (!v.ok) return v;
    this.draft.waypoints[idx] = { x, y };
    return { ok: true };
  }

  deleteSelectedWaypoint(): boolean {
    const idx = this.draft.selectedWaypointIndex;
    if (idx === null || !this.draft.waypoints[idx]) return false;
    this.draft.waypoints.splice(idx, 1);
    this.draft.selectedWaypointIndex = null;
    return true;
  }

  deleteLastWaypoint(): boolean {
    if (this.draft.waypoints.length === 0) return false;
    this.draft.waypoints.pop();
    this.draft.selectedWaypointIndex = null;
    return true;
  }

  canFinishDraft(): boolean {
    return !!(this.draft.portAId && this.draft.portBId && this.draft.waypoints.length >= 2);
  }

  finishDraft(map: WorldMap): { ok: boolean; reason?: string; route?: SeaRoute } {
    const { portAId, portBId, waypoints } = this.draft;
    if (!portAId || !portBId) return { ok: false, reason: 'Select start and end harbours.' };
    const validation = this.validateRoute(map, waypoints, portAId, portBId);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    const id = `sea_${this.nextId++}`;
    const route: SeaRoute = {
      id,
      name: `Sea Route ${this.routes.length + 1}`,
      portAId,
      portBId,
      waypoints: waypoints.map(w => ({ ...w })),
      active: true,
    };
    this.routes.push(route);
    this.clearDraft();
    return { ok: true, route };
  }

  deleteRoute(routeId: string): boolean {
    const idx = this.routes.findIndex(r => r.id === routeId);
    if (idx < 0) return false;
    this.routes.splice(idx, 1);
    return true;
  }

  deleteLastRoute(): SeaRoute | null {
    const r = this.routes.pop();
    return r ?? null;
  }
}
