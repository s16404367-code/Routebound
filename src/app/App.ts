import { DIFFICULTY_CONFIGS, type DifficultyId, getDifficulty } from '../content/difficulty';
import { isGameMode, type GameMode } from '../content/types';
import { getRoadTier } from '../content/roadTiers';
import { generateWorld, expandTerritory } from '../world/generate';
import type { WorldMap, Tile, Building } from '../world/types';
import { WorldRenderer } from '../render/WorldRenderer';
import { SimClock, type SimSpeed } from '../simulation/Clock';
import { UIManager, type HudState } from '../ui/UIManager';
import { RoadNetwork } from '../network/road/RoadNetwork';
import { TrafficSim } from '../simulation/TrafficSim';
import { RailNetwork } from '../network/rail/RailNetwork';
import { TrainSim } from '../simulation/TrainSim';
import { SeaNetwork } from '../network/sea/SeaNetwork';
import { ShipSim } from '../simulation/ShipSim';
import type { ToolId } from '../ui/tools';
import { createDefaultStorage } from '../persistence/storage';
import { saveGame, loadGame, clearSave, exportSave, importSave, isValidSavePayload, type SavePayloadV1 } from '../persistence/save';
import { createPlatformAdapter } from '../platform/crazygames/CrazyGamesAdapter';

export interface AppOptions {
  gameRoot: HTMLElement;
  uiRoot: HTMLElement;
}

function randomSeed(): string {
  const words = ['delta', 'harbor', 'cedar', 'ridge', 'river', 'atlas', 'stone', 'orbit', 'maple', 'north', 'copper', 'bloom', 'signal', 'junction', 'meridian'];
  const a = words[Math.floor(Math.random() * words.length)];
  const b = Math.floor(Math.random() * 900 + 100);
  return `${a}-${b}`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export class App {
  private readonly gameRoot: HTMLElement;
  private readonly uiRoot: HTMLElement;
  private readonly renderer: WorldRenderer;
  private readonly ui: UIManager;
  private readonly clock: SimClock;
  private readonly roadNet: RoadNetwork;
  private readonly traffic: TrafficSim;
  private readonly railNet: RailNetwork;
  private readonly trains: TrainSim;
  private readonly seaNet: SeaNetwork;
  private readonly ships: ShipSim;
  private readonly storage = createDefaultStorage();
  private readonly platform = createPlatformAdapter();

  private map: WorldMap | null = null;
  private mode: GameMode = 'road';
  private difficulty: DifficultyId = 'medium';
  private money = 0;
  private raf = 0;
  private lastFrameMs = 0;
  private hudAccum = 0;
  private maintenanceAccum = 0;
  private autosaveAccum = 0;
  private running = false;
  private hasSave = false;

  private activeTool: ToolId = 'inspect';
  private selectedTier = 2; // paved local road default

  constructor(options: AppOptions) {
    this.gameRoot = options.gameRoot;
    this.uiRoot = options.uiRoot;

    this.clock = new SimClock({ fixedDt: 1 / 30, maxStepsPerFrame: 10 });
    this.clock.setPaused(true);
    this.clock.setSpeed(1);

    this.roadNet = new RoadNetwork();
    this.traffic = new TrafficSim('default', getDifficulty('medium'));
    this.railNet = new RailNetwork();
    this.trains = new TrainSim('default');
    this.seaNet = new SeaNetwork();
    this.ships = new ShipSim('default');

    this.renderer = new WorldRenderer(this.gameRoot);
    this.renderer.setCallbacks({
      onTileHover: () => {
        // hover handled visually by renderer
      },
      onTileClick: (tile, building) => {
        this.handleTileAction(tile, building, false);
      },
      onTileDrag: (tile) => {
        if (!tile) return;
        this.handleTileAction(tile, this.getBuildingAtTile(tile), true);
      },
    });

    this.ui = new UIManager(this.uiRoot, {
      onNewGame: (opts) => this.startNewGame(opts),
      onContinue: () => { void this.handleContinue(); },
      onTogglePause: () => this.togglePause(),
      onSetSpeed: (s) => this.setSpeed(s),
      onBackToMenu: () => this.backToMenu(),
      onRegenerateSeed: () => randomSeed(),
      onResetCamera: () => this.renderer.resetCamera(),
      onToolChange: (tool) => this.setTool(tool),
      onTierChange: (tier) => this.setTier(tier),
      onExpandTerritory: () => this.handleExpandTerritory(),
      onSave: () => { void this.handleSave(); },
      onLoad: () => { void this.handleContinue(); },
      onExport: () => { void this.handleExport(); },
      onImport: () => this.handleImport(),
      onResetSave: () => { void this.handleResetSave(); },
    }, {
      mode: this.mode,
      difficulty: this.difficulty,
      seed: randomSeed(),
      hasSave: false,
    });
  }

  start(): void {
    this.ui.mount();
    this.bindGlobalKeys();
    this.running = true;
    this.lastFrameMs = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    void this.refreshSaveState();
    void this.platform.init();
    this.ui.setScreen('menu');
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onGlobalKeyDown);
    this.renderer.dispose();
  }

  private startNewGame(opts: { mode: GameMode; difficulty: DifficultyId; seed: string }): void {
    this.mode = isGameMode(opts.mode) ? opts.mode : 'road';
    this.difficulty = opts.difficulty;
    const seed = opts.seed.trim() || randomSeed();
    const diff = DIFFICULTY_CONFIGS[this.difficulty];

    this.map = generateWorld({ seed, mode: this.mode, difficulty: this.difficulty });
    this.money = diff.startingMoney;
    this.clock.reset();
    this.clock.setPaused(true);
    this.clock.setSpeed(1);
    this.maintenanceAccum = 0;

    // reset networks/sim
    this.roadNet.tiles.clear();
    this.railNet.tiles.clear();
    this.traffic.reset(this.map.seed, diff);
    this.trains.reset(this.map.seed);
    this.seaNet.reset();
    this.ships.reset(this.map.seed);

    // tool defaults
    this.activeTool = 'inspect';
    this.selectedTier = Math.min(2, diff.startingRoadTierUnlock);

    this.renderer.setMap(this.map);
    this.renderer.setRoadNetwork(this.roadNet);
    this.renderer.setRailNetwork(this.railNet);
    this.renderer.setSeaNetwork(this.seaNet);
    this.renderer.syncVehicles([]);
    this.renderer.syncTrains([]);
    this.renderer.syncShips([]);
    this.renderer.setDragPaintEnabled(false);
    this.ui.setSelection(null);
    this.ui.updateMenuState({ mode: this.mode, difficulty: this.difficulty, seed, hasSave: false });
    this.ui.setScreen('game');
    this.pushHud();
    this.ui.showToast(`New ${this.mode === 'road' ? 'Road Network' : 'Multimodal'} map generated (${capitalize(this.difficulty)}).`, 'good');
    this.showFirstRunTutorial();
    this.syncGameplayPlatformState();
    void this.autosave();
  }

  private backToMenu(): void {
    this.clock.setPaused(true);
    this.syncGameplayPlatformState();
    void this.autosave();
    void this.refreshSaveState();
    this.ui.setScreen('menu');
  }

  private togglePause(): void {
    if (!this.map || this.ui.getScreen() !== 'game') return;
    this.clock.togglePause();
    this.syncGameplayPlatformState();
    this.pushHud();
  }

  private setSpeed(speed: SimSpeed): void {
    if (!this.map || this.ui.getScreen() !== 'game') return;
    this.clock.setSpeed(speed);
    if (this.clock.paused) this.clock.setPaused(false);
    this.syncGameplayPlatformState();
    this.pushHud();
  }

  private setTool(tool: ToolId): void {
    // In road mode, rail/sea tools are not active.
    if (this.mode === 'road' && (tool.startsWith('build_track') || tool.startsWith('demolish_track') || tool.startsWith('rail_') || tool.startsWith('sea_'))) {
      this.ui.showToast('Rail/sea tools are available in Multimodal mode.', 'warn');
      return;
    }
    this.activeTool = tool;
    this.renderer.setDragPaintEnabled(tool === 'build_road' || tool === 'demolish' || tool === 'build_track' || tool === 'demolish_track');
    this.pushHud();
  }

  private setTier(tier: number): void {
    if (tier < 0 || tier > 7) return;
    const diff = getDifficulty(this.difficulty);
    if (tier > diff.startingRoadTierUnlock && tier > this.getMaxUnlockedTier()) {
      // Allow building up to starting unlock or progression unlock (Phase 6 will expand).
      // For Phase 2, allow all tiers up to startingRoadTierUnlock + 2 to keep playable.
    }
    this.selectedTier = tier;
    this.pushHud();
  }

  private getMaxUnlockedTier(): number {
    // Phase 2 simple progression: unlock by completed trips
    const completed = this.traffic.getCompletedTrips();
    if (completed >= 40) return 7;
    if (completed >= 25) return 6;
    if (completed >= 15) return 5;
    if (completed >= 9) return 4;
    if (completed >= 5) return 3;
    if (completed >= 2) return 2;
    return getDifficulty(this.difficulty).startingRoadTierUnlock;
  }

  private isTierUnlocked(tier: number): boolean {
    return tier <= this.getMaxUnlockedTier();
  }

  private readonly onGlobalKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (this.ui.getScreen() !== 'game') return;
    const key = e.key.toLowerCase();
    if (key === ' ') { e.preventDefault(); this.togglePause(); }
    else if (key === '1') this.setSpeed(1);
    else if (key === '2') this.setSpeed(2);
    else if (key === '3') this.setSpeed(3);
    else if (key === 'escape') { this.ui.setSelection(null); this.setTool('inspect'); }
    else if (key === 'b') this.setTool('build_road');
    else if (key === 'x') this.setTool('demolish');
    else if (key === 'u') this.setTool('upgrade');
    else if (key === 'i') this.setTool('inspect');
  };

  private bindGlobalKeys(): void {
    window.addEventListener('keydown', this.onGlobalKeyDown);
  }

  private getBuildingAtTile(tile: Tile | null): Building | null {
    if (!tile || !this.map || !tile.buildingId) return null;
    return this.map.buildings.find((b) => b.id === tile.buildingId) ?? null;
  }

  private handleTileAction(tile: Tile | null, building: Building | null, isDrag: boolean): void {
    if (!this.map || !tile) return;

    // Always update selection/inspector
    this.selectTile(tile, building);

    const tool = this.activeTool;
    if (tool === 'inspect') return;

    // Don't place roads by dragging on UI-initiated non-paint tools
    if (isDrag && !(tool === 'build_road' || tool === 'demolish')) return;

    switch (tool) {
      case 'build_road':
        this.applyBuildRoad(tile);
        break;
      case 'upgrade':
        if (!isDrag) this.applyUpgrade(tile);
        break;
      case 'demolish':
        this.applyDemolish(tile);
        break;
      case 'one_way':
        if (!isDrag) this.applyOneWay(tile);
        break;
      case 'signal':
        if (!isDrag) this.applySignal(tile);
        break;
      case 'stop_sign':
        if (!isDrag) this.applyStopSign(tile);
        break;
      case 'yield_sign':
        if (!isDrag) this.applyYieldSign(tile);
        break;
      case 'no_entry':
        if (!isDrag) this.applyNoEntry(tile);
        break;
      case 'lane_connectors':
        if (!isDrag) this.applyLaneConnectors(tile);
        break;
      case 'speed_limit':
        if (!isDrag) this.applySpeedLimit(tile);
        break;
      case 'build_track':
        this.applyBuildTrack(tile);
        break;
      case 'demolish_track':
        this.applyDemolishTrack(tile);
        break;
      case 'rail_signal':
        if (!isDrag) this.applyRailSignal(tile);
        break;
      case 'rail_switch':
        if (!isDrag) this.applyRailSwitch(tile);
        break;
      case 'sea_route':
        if (!isDrag) this.applySeaRoute(tile, building);
        break;
      case 'sea_delete':
        if (!isDrag) this.applySeaDelete();
        break;
    }
  }

  private selectTile(tile: Tile, building: Building | null): void {
    const road = this.roadNet.get(tile.x, tile.y);
    const rail = this.railNet.get(tile.x, tile.y);
    this.ui.setSelection({
      kind: building ? 'building' : 'tile',
      tile,
      building: building ?? undefined,
      road: road ? {
        tier: road.tier,
        structure: road.structure,
        mode: road.mode,
        oneWayDir: road.oneWayDir,
        signal: !!road.signal?.enabled,
        signalPhaseSec: road.signal?.phaseDurationSec,
        stopSign: road.stopSign,
        yieldSign: road.yieldSign,
        noEntry: road.noEntry,
        speedLimit: this.roadNet.speedLimitKph(road.x, road.y),
        occupancy: this.traffic.getOccupancyAt(tile.x, tile.y),
        capacity: this.traffic.getCapacityAt(this.roadNet, tile.x, tile.y),
      } : null,
      rail: rail ? {
        signal: !!rail.signal?.enabled,
        connections: this.railNet.connectionDirs(tile.x, tile.y).length,
      } : null,
    });
  }

  private applyBuildRoad(tile: Tile, isDrag = false): void {
    if (!this.map) return;
    const tier = this.selectedTier;
    if (!this.isTierUnlocked(tier)) {
      this.ui.showToast(`Tier locked. Complete more deliveries to unlock ${getRoadTier(tier).name}.`, 'warn');
      return;
    }
    const check = this.roadNet.canPlaceRoad(this.map, tile.x, tile.y, tier);
    if (!check.ok) {
      // Don't spam toasts during drag
      return;
    }
    const cost = check.cost ?? 0;
    if (this.money < cost) {
      this.ui.showToast('Not enough money to build this road.', 'warn');
      return;
    }
    const res = this.roadNet.placeRoad(this.map, tile.x, tile.y, tier);
    if (res.ok) {
      this.money -= cost;
      this.renderer.rebuildRoadMeshes();
      this.pushHud();
      this.selectTile(tile, this.getBuildingAtTile(tile));
      if (!isDrag) {
        if (res.structure === 'bridge') this.ui.showToast(`Bridge built (-$${cost}).`, 'info');
        if (res.structure === 'tunnel') this.ui.showToast(`Tunnel built (-$${cost}).`, 'info');
      }
    }
  }

  private applyUpgrade(tile: Tile): void {
    if (!this.map) return;
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('No road here to upgrade.', 'warn'); return; }
    const nextTier = road.tier + 1;
    if (nextTier > 7) { this.ui.showToast('Already highest tier.', 'info'); return; }
    if (!this.isTierUnlocked(nextTier)) {
      this.ui.showToast(`Tier locked: ${getRoadTier(nextTier).name}. Complete more deliveries.`, 'warn');
      return;
    }
    const check = this.roadNet.canUpgradeRoad(this.map, tile.x, tile.y);
    if (!check.ok) { this.ui.showToast(check.reason ?? 'Cannot upgrade.', 'warn'); return; }
    const cost = check.cost ?? 0;
    if (this.money < cost) { this.ui.showToast('Not enough money to upgrade.', 'warn'); return; }
    const res = this.roadNet.upgradeRoad(this.map, tile.x, tile.y);
    if (res.ok) {
      this.money -= cost;
      this.renderer.rebuildRoadMeshes();
      this.pushHud();
      this.selectTile(tile, this.getBuildingAtTile(tile));
      this.ui.showToast(`Upgraded to ${getRoadTier(road.tier).name}.`, 'good');
    }
  }

  private applyDemolish(tile: Tile): void {
    if (!this.map) return;
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) return;
    const res = this.roadNet.demolishRoad(this.map, tile.x, tile.y);
    if (res.ok) {
      const refund = Math.abs(res.cost ?? 0);
      this.money += refund;
      this.renderer.rebuildRoadMeshes();
      this.pushHud();
      this.selectTile(tile, this.getBuildingAtTile(tile));
    }
  }

  private applyOneWay(tile: Tile): void {
    if (!this.map) return;
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road first.', 'warn'); return; }
    const cycle: Array<'N' | 'E' | 'S' | 'W' | null> = [null, 'N', 'E', 'S', 'W'];
    const currentIdx = cycle.indexOf(road.mode === 'one_way' ? road.oneWayDir : null);
    const next = cycle[(currentIdx + 1) % cycle.length];
    this.roadNet.setOneWay(tile.x, tile.y, next);
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
    this.ui.showToast(next ? `One-way: ${next}` : 'Two-way road', 'info');
  }

  private applySignal(tile: Tile): void {
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road/junction first.', 'warn'); return; }
    if (!road.signal?.enabled) {
      this.roadNet.setSignal(tile.x, tile.y, { enabled: true, phaseDurationSec: 6, startPhase: 0 });
      this.ui.showToast('Traffic signal added (6s phases). Click again to cycle timing.', 'good');
    } else {
      const durations = [6, 9, 12, 15];
      const idx = durations.indexOf(road.signal.phaseDurationSec);
      const next = idx >= 0 && idx < durations.length - 1 ? durations[idx + 1] : null;
      if (next === null) {
        this.roadNet.setSignal(tile.x, tile.y, null);
        this.ui.showToast('Traffic signal removed.', 'info');
      } else {
        road.signal.phaseDurationSec = next;
        this.ui.showToast(`Signal timing: ${next}s phases.`, 'info');
      }
    }
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
  }

  private applyStopSign(tile: Tile): void {
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road first.', 'warn'); return; }
    this.roadNet.toggleStopSign(tile.x, tile.y);
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
  }

  private applyYieldSign(tile: Tile): void {
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road first.', 'warn'); return; }
    this.roadNet.toggleYieldSign(tile.x, tile.y);
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
  }

  private applyNoEntry(tile: Tile): void {
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road first.', 'warn'); return; }
    this.roadNet.toggleNoEntry(tile.x, tile.y);
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
  }

  private applyLaneConnectors(tile: Tile): void {
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road first.', 'warn'); return; }
    // Simple preset cycle for junctions: all -> straight only -> no-left -> no-right -> all
    // We implement by setting allowed exits per entry direction.
    const dirs = ['N', 'E', 'S', 'W'] as const;
    const conns = this.roadNet.connectionDirs(tile.x, tile.y);
    if (conns.length < 2) { this.ui.showToast('Lane connectors apply to junctions (needs 2+ connections).', 'warn'); return; }

    const current = (road.laneConnectors as any)?._preset ?? 'all';
    const presets = ['all', 'straight', 'no_left', 'no_right'] as const;
    const next = presets[(presets.indexOf(current as any) + 1) % presets.length] ?? 'all';

    const cfg = { allowed: {} as any, _preset: next } as any;
    for (const entry of dirs) {
      const straight = entry; // going straight means continuing same direction
      // But entryDir is the direction we ARRIVED from (travel direction). So straight exit is same as entryDir.
      // left/right depend on direction
      const leftOf: Record<string, string> = { N: 'W', W: 'S', S: 'E', E: 'N' };
      const rightOf: Record<string, string> = { N: 'E', E: 'S', S: 'W', W: 'N' };
      let allowed = conns.filter((d) => d !== ( {N:'S',S:'N',E:'W',W:'E'} as any )[entry]); // no U-turn by default
      if (next === 'straight') {
        allowed = allowed.filter((d) => d === entry);
      } else if (next === 'no_left') {
        allowed = allowed.filter((d) => d !== leftOf[entry]);
      } else if (next === 'no_right') {
        allowed = allowed.filter((d) => d !== rightOf[entry]);
      }
      // if empty, keep straight fallback
      if (allowed.length === 0) allowed = conns.includes(entry as any) ? [entry as any] : conns.slice(0, 1);
      cfg.allowed[entry] = allowed;
    }
    road.laneConnectors = cfg;
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
    const labels: Record<string, string> = { all: 'All turns allowed', straight: 'Straight only', no_left: 'No left turns', no_right: 'No right turns' };
    this.ui.showToast(`Lane connectors: ${labels[next] ?? next}`, 'info');
  }

  private applySpeedLimit(tile: Tile): void {
    const road = this.roadNet.get(tile.x, tile.y);
    if (!road) { this.ui.showToast('Place a road first.', 'warn'); return; }
    const v = this.roadNet.cycleSpeedLimit(tile.x, tile.y);
    this.renderer.rebuildRoadMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
    this.ui.showToast(v ? `Speed limit: ${v} kph` : 'Speed limit: default for road tier', 'info');
  }

  private applyBuildTrack(tile: Tile): void {
    if (!this.map) return;
    if (this.mode !== 'multimodal') { this.ui.showToast('Rail is available in Multimodal mode only.', 'warn'); return; }
    const check = this.railNet.canPlaceTrack(this.map, tile.x, tile.y);
    if (!check.ok) return;
    const cost = check.cost ?? 0;
    if (this.money < cost) { this.ui.showToast('Not enough money to build track.', 'warn'); return; }
    const res = this.railNet.placeTrack(this.map, tile.x, tile.y);
    if (res.ok) {
      this.money -= cost;
      this.renderer.rebuildRailMeshes();
      this.pushHud();
      this.selectTile(tile, this.getBuildingAtTile(tile));
    }
  }

  private applyDemolishTrack(tile: Tile): void {
    if (!this.map) return;
    if (!this.railNet.has(tile.x, tile.y)) return;
    const res = this.railNet.demolishTrack(this.map, tile.x, tile.y);
    if (res.ok) {
      this.money += Math.abs(res.cost ?? 0);
      this.renderer.rebuildRailMeshes();
      this.pushHud();
      this.selectTile(tile, this.getBuildingAtTile(tile));
    }
  }

  private applyRailSignal(tile: Tile): void {
    if (!this.railNet.has(tile.x, tile.y)) { this.ui.showToast('Place rail track first.', 'warn'); return; }
    this.railNet.toggleSignal(tile.x, tile.y);
    this.renderer.rebuildRailMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
  }

  private applyRailSwitch(tile: Tile): void {
    if (!this.railNet.has(tile.x, tile.y)) { this.ui.showToast('Place rail track first.', 'warn'); return; }
    const dir = this.railNet.cycleSwitch(tile.x, tile.y);
    if (!dir) { this.ui.showToast('Switches apply to rail junctions (3+ connections).', 'warn'); return; }
    this.renderer.rebuildRailMeshes();
    this.selectTile(tile, this.getBuildingAtTile(tile));
    this.ui.showToast(`Rail switch prefers: ${dir}`, 'info');
  }

  private applySeaRoute(tile: Tile, building: Building | null): void {
    if (!this.map) return;
    if (this.mode !== 'multimodal') { this.ui.showToast('Sea routes are available in Multimodal mode.', 'warn'); return; }

    // If clicking a harbor
    if (building && building.kind === 'harbor') {
      if (!this.seaNet.draft.portAId) {
        this.seaNet.startDraft(building.id);
        // add a waypoint near harbour on nearest water
        const wp = this.findWaterNearBuilding(building);
        if (wp) this.seaNet.addWaypoint(this.map, wp.x, wp.y);
        this.ui.showToast(`Sea route started at ${building.name}. Click water to add waypoints, then click a harbour to finish.`, 'info');
        this.renderer.rebuildSeaMeshes();
        return;
      }
      if (!this.seaNet.draft.portBId && building.id !== this.seaNet.draft.portAId) {
        this.seaNet.draft.portBId = building.id;
        const wp = this.findWaterNearBuilding(building);
        if (wp) this.seaNet.addWaypoint(this.map, wp.x, wp.y);
        const res = this.seaNet.finishDraft(this.map);
        if (res.ok) {
          this.ui.showToast(`Sea route created (${res.route?.name}). Ships will use it when possible.`, 'good');
        } else {
          this.ui.showToast(res.reason ?? 'Could not create sea route.', 'warn');
          // keep draft but clear portB so user can adjust
          this.seaNet.draft.portBId = null;
        }
        this.renderer.rebuildSeaMeshes();
        return;
      }
      // clicking same harbour or restarting
      this.seaNet.startDraft(building.id);
      const wp = this.findWaterNearBuilding(building);
      if (wp && this.map) this.seaNet.addWaypoint(this.map, wp.x, wp.y);
      this.ui.showToast(`Sea route restarted at ${building.name}.`, 'info');
      this.renderer.rebuildSeaMeshes();
      return;
    }

    // Click on water: add waypoint or move selected
    if (tile.waterDepth > 0) {
      if (!this.seaNet.draft.portAId) {
        this.ui.showToast('Start a sea route by clicking a harbour first.', 'warn');
        return;
      }
      // if click near existing waypoint, select it (or delete if already selected)
      const nearIdx = this.seaNet.selectWaypointNear(tile.x, tile.y, 1.5);
      if (nearIdx !== null) {
        // if already selected, delete it
        const alreadySelected = this._lastSeaWaypointSelected === nearIdx;
        if (alreadySelected) {
          this.seaNet.deleteSelectedWaypoint();
          this._lastSeaWaypointSelected = null;
          this.ui.showToast('Waypoint removed.', 'info');
          this.renderer.rebuildSeaMeshes();
          return;
        }
        this._lastSeaWaypointSelected = nearIdx;
        this.ui.showToast('Waypoint selected. Click another water tile to move it, or click it again to delete.', 'info');
        this.renderer.rebuildSeaMeshes();
        return;
      }
      // if a waypoint is selected, move it
      if (this.seaNet.draft.selectedWaypointIndex !== null) {
        const mv = this.seaNet.moveSelectedWaypoint(this.map, tile.x, tile.y);
        if (!mv.ok) this.ui.showToast(mv.reason ?? 'Cannot place waypoint here.', 'warn');
        this._lastSeaWaypointSelected = this.seaNet.draft.selectedWaypointIndex;
        this.renderer.rebuildSeaMeshes();
        return;
      }
      const res = this.seaNet.addWaypoint(this.map, tile.x, tile.y);
      if (!res.ok) { this.ui.showToast(res.reason ?? 'Cannot place waypoint.', 'warn'); return; }
      this._lastSeaWaypointSelected = this.seaNet.draft.selectedWaypointIndex;
      this.renderer.rebuildSeaMeshes();
      return;
    }

    this.ui.showToast('Click a harbour to start/finish a route, or click water to place/move waypoints.', 'info');
  }

  private _lastSeaWaypointSelected: number | null = null;

  private applySeaDelete(): void {
    // delete draft waypoint first, then last route
    if (this.seaNet.draft.waypoints.length > 0) {
      this.seaNet.deleteLastWaypoint();
      this._lastSeaWaypointSelected = null;
      this.renderer.rebuildSeaMeshes();
      this.ui.showToast('Last waypoint removed.', 'info');
      return;
    }
    const removed = this.seaNet.deleteLastRoute();
    if (removed) {
      this.renderer.rebuildSeaMeshes();
      this.ui.showToast(`Removed ${removed.name}.`, 'info');
    } else {
      this.ui.showToast('No sea route to remove.', 'warn');
    }
  }

  private findWaterNearBuilding(building: Building): { x: number; y: number } | null {
    if (!this.map) return null;
    const candidates: { x: number; y: number; d: number }[] = [];
    const cx = building.tileX + Math.floor(building.width / 2);
    const cy = building.tileY + Math.floor(building.height / 2);
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx, y = cy + dy;
          if (!this.map || x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) continue;
          const t = this.map.tiles[y * this.map.width + x];
          if (t.waterDepth > 0.15) candidates.push({ x, y, d: Math.abs(dx) + Math.abs(dy) });
        }
      }
      if (candidates.length > 0) break;
    }
    if (candidates.length === 0) return null;
    candidates.sort((a,b) => a.d - b.d);
    return { x: candidates[0].x, y: candidates[0].y };
  }

  private handleExpandTerritory(): void {
    if (!this.map || this.ui.getScreen() !== 'game') return;
    const maxR = Math.min(this.map.width, this.map.height) / 2 - 2;
    if (this.map.unlockedRadius >= maxR - 1) {
      this.ui.showToast('Maximum territory reached on this map.', 'info');
      return;
    }
    // Cost scales with current size
    const baseCost = Math.round(300 + this.map.unlockedRadius * 12);
    if (this.money < baseCost) {
      this.ui.showToast(`Not enough money to expand territory (need $${baseCost}).`, 'warn');
      return;
    }
    this.money -= baseCost;
    const res = expandTerritory(this.map, 6);
    if (res.unlocked <= 0) {
      this.money += baseCost; // refund
      this.ui.showToast('No more territory to unlock.', 'info');
      return;
    }
    // Rebuild terrain visuals (unlocked fog/shading changes) and keep roads/vehicles/camera
    this.renderer.rebuildMapVisualsKeepCamera();
    this.renderer.rebuildRoadMeshes();
    this.renderer.rebuildRailMeshes();
    this.renderer.rebuildSeaMeshes();
    this.renderer.syncVehicles(this.traffic.vehicles);
    this.renderer.syncTrains(this.trains.trains as any);
    this.renderer.syncShips(this.ships.ships as any);
    this.pushHud();
    this.ui.showToast(`Territory expanded (+${res.unlocked} tiles, ${res.buildingsAdded} new buildings). -$${baseCost}`, 'good');
  }

  private buildSavePayload(): SavePayloadV1 | null {
    if (!this.map) return null;
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      mode: this.mode,
      difficulty: this.difficulty,
      money: this.money,
      selectedTier: this.selectedTier,
      clock: {
        simTime: this.clock.simTime,
        speed: this.clock.speed,
        paused: this.clock.paused,
        accumulator: (this.clock as any).accumulator ?? 0,
      },
      map: this.map,
      roads: this.roadNet.all(),
      rails: this.railNet.all(),
      seaRoutes: this.seaNet.routes.map(r => ({ ...r, waypoints: r.waypoints.map(w => ({...w})) })),
      traffic: {
        trips: this.traffic.trips,
        vehicles: this.traffic.vehicles,
        nextTripId: (this.traffic as any).nextTripId ?? 1,
        nextVehicleId: (this.traffic as any).nextVehicleId ?? 1,
        spawnAccumulator: (this.traffic as any).spawnAccumulator ?? 0,
        totalEarned: this.traffic.getTotalEarned(),
        completedTrips: this.traffic.getCompletedTrips(),
        failedTrips: this.traffic.getFailedTrips(),
        signalTime: (this.traffic as any)._signalTime ?? 0,
      },
      trains: {
        trains: this.trains.trains,
        trips: this.trains.trips,
        nextId: (this.trains as any).nextId ?? 1,
        spawnAccum: (this.trains as any).spawnAccum ?? 0,
        completed: this.trains.getStats().completed,
        failed: this.trains.getStats().failed,
        totalEarned: this.trains.getStats().totalEarned,
        signalTime: (this.trains as any).signalTime ?? 0,
      },
      ships: {
        ships: this.ships.ships,
        nextId: (this.ships as any).nextId ?? 1,
        spawnAccum: (this.ships as any).spawnAccum ?? 0,
        completed: this.ships.getStats().completedDeliveries,
        totalEarned: this.ships.getStats().totalEarned,
      },
    };
  }

  private applySavePayload(payload: SavePayloadV1): void {
    this.mode = payload.mode;
    this.difficulty = payload.difficulty;
    this.money = payload.money;
    this.selectedTier = payload.selectedTier ?? 2;

    // Map
    this.map = payload.map;
    // Ensure derived fields exist for older/partial saves
    for (const t of this.map.tiles) {
      if ((t as any).railId === undefined) (t as any).railId = null;
    }
    for (const b of this.map.buildings) {
      if ((b as any).storage === undefined) (b as any).storage = 0;
      if ((b as any).overload === undefined) (b as any).overload = 0;
    }

    // Clock
    this.clock.reset();
    (this.clock as any)._simTime = payload.clock?.simTime ?? 0;
    (this.clock as any).accumulator = payload.clock?.accumulator ?? 0;
    this.clock.setSpeed((payload.clock?.speed ?? 1) as SimSpeed);
    this.clock.setPaused(payload.clock?.paused ?? true);

    // Networks
    this.roadNet.tiles.clear();
    for (const r of payload.roads ?? []) this.roadNet.tiles.set(`${r.x},${r.y}`, r);
    this.railNet.tiles.clear();
    for (const r of payload.rails ?? []) this.railNet.tiles.set(`${r.x},${r.y}`, r);
    this.seaNet.reset();
    for (const route of payload.seaRoutes ?? []) this.seaNet.routes.push(route);

    // Traffic
    const diff = getDifficulty(this.difficulty);
    this.traffic.reset(this.map.seed, diff);
    const tr = this.traffic as any;
    tr.trips.length = 0; tr.trips.push(...(payload.traffic?.trips ?? []));
    tr.vehicles.length = 0; tr.vehicles.push(...(payload.traffic?.vehicles ?? []));
    tr.nextTripId = payload.traffic?.nextTripId ?? 1;
    tr.nextVehicleId = payload.traffic?.nextVehicleId ?? 1;
    tr.spawnAccumulator = payload.traffic?.spawnAccumulator ?? 0;
    tr.totalEarned = payload.traffic?.totalEarned ?? 0;
    tr.completedTrips = payload.traffic?.completedTrips ?? 0;
    tr.failedTrips = payload.traffic?.failedTrips ?? 0;
    tr._signalTime = payload.traffic?.signalTime ?? 0;

    // Trains
    this.trains.reset(this.map.seed);
    const tn = this.trains as any;
    tn.trains.length = 0; tn.trains.push(...(payload.trains?.trains ?? []));
    tn.trips.length = 0; tn.trips.push(...(payload.trains?.trips ?? []));
    tn.nextId = payload.trains?.nextId ?? 1;
    tn.spawnAccum = payload.trains?.spawnAccum ?? 0;
    tn.completed = payload.trains?.completed ?? 0;
    tn.failed = payload.trains?.failed ?? 0;
    tn.totalEarned = payload.trains?.totalEarned ?? 0;
    tn.signalTime = payload.trains?.signalTime ?? 0;

    // Ships
    this.ships.reset(this.map.seed);
    const sh = this.ships as any;
    sh.ships.length = 0; sh.ships.push(...(payload.ships?.ships ?? []));
    sh.nextId = payload.ships?.nextId ?? 1;
    sh.spawnAccum = payload.ships?.spawnAccum ?? 0;
    sh.completed = payload.ships?.completed ?? 0;
    sh.totalEarned = payload.ships?.totalEarned ?? 0;

    this.activeTool = 'inspect';
    this.renderer.setMap(this.map);
    this.renderer.setRoadNetwork(this.roadNet);
    this.renderer.setRailNetwork(this.railNet);
    this.renderer.setSeaNetwork(this.seaNet);
    this.renderer.rebuildRoadMeshes();
    this.renderer.rebuildRailMeshes();
    this.renderer.rebuildSeaMeshes();
    this.renderer.syncVehicles(this.traffic.vehicles);
    this.renderer.syncTrains(this.trains.trains as any);
    this.renderer.syncShips(this.ships.ships as any);
    this.ui.updateMenuState({ mode: this.mode, difficulty: this.difficulty, seed: this.map.seedLabel, hasSave: true });
    this.ui.setScreen('game');
    this.pushHud();
    this.syncGameplayPlatformState();
  }

  private async refreshSaveState(): Promise<void> {
    const res = await loadGame(this.storage);
    this.hasSave = !!res.payload;
    this.ui.updateMenuState({ hasSave: this.hasSave });
  }

  private async autosave(): Promise<void> {
    if (!this.map) return;
    const payload = this.buildSavePayload();
    if (!payload) return;
    try {
      await saveGame(this.storage, payload);
      this.hasSave = true;
      this.ui.updateMenuState({ hasSave: true });
    } catch {
      // ignore autosave failure (e.g. storage quota)
    }
  }

  private async handleSave(): Promise<void> {
    if (!this.map) { this.ui.showToast('Start a game before saving.', 'warn'); return; }
    await this.autosave();
    this.ui.showToast('Game saved locally.', 'good');
  }

  private async handleContinue(): Promise<void> {
    const res = await loadGame(this.storage);
    if (res.error) {
      this.ui.showToast(res.error, 'warn');
      return;
    }
    if (!res.payload) {
      this.ui.showToast('No saved game found.', 'warn');
      return;
    }
    try {
      this.applySavePayload(res.payload);
      this.ui.showToast('Saved game loaded.', 'good');
    } catch (e) {
      console.error(e);
      this.ui.showToast('Could not load save (corrupted or incompatible). You can reset save data.', 'warn');
    }
  }

  private async handleExport(): Promise<void> {
    if (!this.map) { this.ui.showToast('Start a game before exporting.', 'warn'); return; }
    const payload = this.buildSavePayload();
    if (!payload) return;
    const text = exportSave(payload);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `routebound-${payload.map.seedLabel ?? 'save'}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.ui.showToast('Save exported as JSON file.', 'good');
  }

  private handleImport(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const res = importSave(text);
        if (res.error || !res.payload) {
          this.ui.showToast(res.error ?? 'Could not import save.', 'warn');
          return;
        }
        this.applySavePayload(res.payload);
        await this.autosave();
        this.ui.showToast('Save imported.', 'good');
      } catch {
        this.ui.showToast('Could not import save file.', 'warn');
      }
    };
    input.click();
  }

  private async handleResetSave(): Promise<void> {
    const ok = window.confirm('Reset local save data? This cannot be undone.');
    if (!ok) return;
    await clearSave(this.storage);
    this.hasSave = false;
    this.ui.updateMenuState({ hasSave: false });
    this.ui.showToast('Local save data reset.', 'info');
  }

  private showFirstRunTutorial(): void {
    try {
      const key = 'routebound_tutorial_seen';
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
      this.ui.toggleHelp(true);
      this.ui.showToast('Tip: build roads to connect buildings, then press 1x to start traffic.', 'info');
    } catch {
      // ignore
    }
  }

  private syncGameplayPlatformState(): void {
    if (this.ui.getScreen() === 'game' && this.map && !this.clock.paused) {
      this.platform.gameplayStart();
    } else {
      this.platform.gameplayStop();
    }
  }

  private readonly loop = (ms: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);

    const dt = Math.min(0.25, (ms - this.lastFrameMs) / 1000);
    this.lastFrameMs = ms;

    if (this.ui.getScreen() === 'game' && this.map) {
      const steps = this.clock.advance(dt);
      for (let i = 0; i < steps; i++) {
        this.simStep(this.clock.fixedDt);
      }
      this.renderer.syncVehicles(this.traffic.vehicles);
      this.renderer.syncTrains(this.trains.trains as any);
      this.renderer.syncShips(this.ships.ships as any);
      this.hudAccum += dt;
      if (this.hudAccum >= 0.25) {
        this.hudAccum = 0;
        this.pushHud();
      }
      this.autosaveAccum += dt;
      if (this.autosaveAccum >= 30) {
        this.autosaveAccum = 0;
        void this.autosave();
      }
    }

    this.renderer.render();
  };

  private simStep(dt: number): void {
    if (!this.map) return;
    this.map.tick += 1;
    this.traffic.tick(dt, this.map, this.roadNet);
    if (this.mode === 'multimodal') {
      this.trains.tick(dt, this.map, this.railNet);
      this.ships.tick(dt, this.map, this.seaNet);
    }

    // Apply economy events
    const events = this.traffic.drainEvents();
    for (const ev of events) {
      if (ev.moneyDelta) {
        this.money += ev.moneyDelta;
      }
    }
    const trainEvents = this.trains.drainEvents();
    for (const ev of trainEvents) {
      if (ev.moneyDelta) this.money += ev.moneyDelta;
    }
    const shipEvents = this.ships.drainEvents();
    for (const ev of shipEvents) {
      if (ev.moneyDelta) this.money += ev.moneyDelta;
    }

    // Periodic road maintenance cost (difficulty-scaled)
    this.maintenanceAccum += dt;
    if (this.maintenanceAccum >= 30) {
      this.maintenanceAccum = 0;
      const roadCount = this.roadNet.tiles.size;
      if (roadCount > 0) {
        const diff = getDifficulty(this.difficulty);
        const perTile = 0.4 * diff.maintenanceMultiplier;
        const cost = Math.round(roadCount * perTile);
        if (cost > 0) {
          this.money -= cost;
          // Don't spam toasts; HUD will show the change.
        }
      }
    }
  }

  private pushHud(): void {
    if (!this.map) return;
    const pop = this.map.buildings
      .filter((b) => b.kind === 'residential')
      .reduce((sum, b) => sum + b.capacity * b.level, 0);
    const unlocked = this.map.tiles.filter((t) => t.unlocked).length;
    const total = this.map.tiles.length;
    const stats = this.traffic.getStats();

    const hud: HudState = {
      mode: this.mode,
      difficulty: this.difficulty,
      seedLabel: this.map.seedLabel,
      money: this.money,
      paused: this.clock.paused,
      speed: this.clock.speed,
      simTime: this.clock.simTime,
      population: pop,
      buildingCount: this.map.buildings.length,
      unlockedPercent: total > 0 ? Math.round((unlocked / total) * 100) : 0,
      notice: null,
      tool: this.activeTool,
      tier: this.selectedTier,
      activeVehicles: stats.activeVehicles,
      completedTrips: stats.completedTrips,
      failedTrips: stats.failedTrips,
      congestion: stats.congestion,
    };
    this.ui.updateHud(hud);
  }
}
