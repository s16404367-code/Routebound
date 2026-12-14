export interface SeaWaypoint {
  x: number;
  y: number;
}

export interface SeaRoute {
  id: string;
  name: string;
  portAId: string; // building id of harbor
  portBId: string; // building id of harbor
  waypoints: SeaWaypoint[]; // includes endpoints near ports; ordered A -> B
  active: boolean;
}

export interface SeaRouteDraft {
  portAId: string | null;
  waypoints: SeaWaypoint[];
  portBId: string | null;
  selectedWaypointIndex: number | null;
}
