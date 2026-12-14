export type ToolId =
  | 'inspect'
  | 'build_road'
  | 'upgrade'
  | 'demolish'
  | 'one_way'
  | 'signal'
  | 'stop_sign'
  | 'yield_sign'
  | 'no_entry'
  | 'lane_connectors'
  | 'speed_limit'
  | 'build_track'
  | 'demolish_track'
  | 'rail_signal'
  | 'rail_switch'
  | 'sea_route'
  | 'sea_delete';

export interface ToolDef {
  id: ToolId;
  label: string;
  icon: string;
  hint: string;
  group: 'basic' | 'road' | 'traffic' | 'rail' | 'sea';
}

export const TOOLS: ToolDef[] = [
  { id: 'inspect', label: 'Inspect', icon: '◎', hint: 'Click tiles/buildings to inspect.', group: 'basic' },
  { id: 'build_road', label: 'Draw Road', icon: '╋', hint: 'Click and drag on the map to draw roads. Roads auto-connect. Building on shallow water makes a bridge; on rock/mountain makes a tunnel.', group: 'road' },
  { id: 'upgrade', label: 'Upgrade', icon: '↑', hint: 'Click a road to upgrade it to the next tier.', group: 'road' },
  { id: 'demolish', label: 'Demolish', icon: '✕', hint: 'Click a road to remove it (partial refund).', group: 'road' },
  { id: 'one_way', label: 'One-Way', icon: '→', hint: 'Click a road to cycle one-way direction (N/E/S/W/off).', group: 'traffic' },
  { id: 'signal', label: 'Signal', icon: '●', hint: 'Click a road/junction to add a traffic light. Click again to cycle phase timing (6/9/12/15s) or remove.', group: 'traffic' },
  { id: 'stop_sign', label: 'Stop', icon: '⬢', hint: 'Click a road to toggle a stop sign.', group: 'traffic' },
  { id: 'yield_sign', label: 'Yield', icon: '▽', hint: 'Click a road to toggle a yield sign.', group: 'traffic' },
  { id: 'no_entry', label: 'No Entry', icon: '⊘', hint: 'Click a road to toggle a no-entry restriction.', group: 'traffic' },
  { id: 'lane_connectors', label: 'Turns', icon: '⤴', hint: 'Click a junction to cycle lane-connector presets (all / no-left / no-right / straight-only).', group: 'traffic' },
  { id: 'speed_limit', label: 'Speed', icon: '⏱', hint: 'Click a road to cycle speed limit override (20/40/60/80/default).', group: 'traffic' },
  { id: 'build_track', label: 'Draw Track', icon: 'ǂ', hint: 'Multimodal: click/drag on land to place rail track. Connect the Central Station to other station points by track.', group: 'rail' },
  { id: 'demolish_track', label: 'Remove Track', icon: '⨯', hint: 'Multimodal: remove rail track.', group: 'rail' },
  { id: 'rail_signal', label: 'Rail Signal', icon: '◉', hint: 'Multimodal: toggle a rail block signal.', group: 'rail' },
  { id: 'rail_switch', label: 'Switch', icon: 'Y', hint: 'Multimodal: cycle junction switch preference.', group: 'rail' },
  { id: 'sea_route', label: 'Sea Route', icon: '⚓', hint: 'Multimodal: 1) Click a harbour to start. 2) Click water tiles to add waypoints. 3) Click another harbour to finish. Click a waypoint to select/delete.', group: 'sea' },
  { id: 'sea_delete', label: 'Clear Routes', icon: '⎚', hint: 'Multimodal: remove the selected/last sea route.', group: 'sea' },
];
