export type RoadDir = 'N' | 'E' | 'S' | 'W';

export const ROAD_DIRS: RoadDir[] = ['N', 'E', 'S', 'W'];

export const DIR_VECTORS: Record<RoadDir, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

export const OPPOSITE_DIR: Record<RoadDir, RoadDir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

export type RoadMode = 'two_way' | 'one_way';

export interface SignalConfig {
  enabled: boolean;
  phaseDurationSec: number; // seconds per phase
  /** 0 = NS green first, 1 = EW green first */
  startPhase: 0 | 1;
}

export interface LaneConnectorConfig {
  /**
   * For each incoming direction, which outgoing directions are allowed.
   * If missing for a dir, default is all except U-turn (and respecting one-way).
   */
  allowed: Partial<Record<RoadDir, RoadDir[]>>;
}

export type RoadStructure = 'normal' | 'bridge' | 'tunnel';

export interface RoadTile {
  x: number;
  y: number;
  tier: number; // 0..7 index into ROAD_TIERS
  structure: RoadStructure;
  mode: RoadMode;
  oneWayDir: RoadDir | null; // required when mode === 'one_way'
  signal: SignalConfig | null;
  stopSign: boolean;
  yieldSign: boolean;
  noEntry: boolean; // blocks entry into this tile (used as a restriction marker)
  speedLimitOverride: number | null; // kph
  laneConnectors: LaneConnectorConfig | null;
}

export interface RoadEdge {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  dir: RoadDir; // direction of travel from -> to
  tier: number;
  speedLimitKph: number;
  capacity: number; // vehicles per lane equivalent
}

export interface RoadPathNode {
  x: number;
  y: number;
}

export interface RoadPath {
  nodes: RoadPathNode[]; // includes start and end
  length: number; // number of edges
  cost: number;
}
