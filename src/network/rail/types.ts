export type RailDir = 'N' | 'E' | 'S' | 'W';

export const RAIL_DIRS: RailDir[] = ['N', 'E', 'S', 'W'];

export const RAIL_DIR_VECTORS: Record<RailDir, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

export const OPPOSITE_RAIL_DIR: Record<RailDir, RailDir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

export interface RailSignalConfig {
  enabled: boolean;
}

export interface RailTile {
  x: number;
  y: number;
  /** junction switch: when multiple exits exist, preferred exit by entry dir */
  switchTo?: Partial<Record<RailDir, RailDir>>;
  signal?: RailSignalConfig | null;
}

export interface RailNodeRef {
  x: number;
  y: number;
}

export interface RailPathNode {
  x: number;
  y: number;
}

export interface RailPathResult {
  nodes: RailPathNode[];
  length: number;
}
