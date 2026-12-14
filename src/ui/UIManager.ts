import { DIFFICULTY_CONFIGS, type DifficultyId } from '../content/difficulty';
import { GAME_MODES, type GameMode } from '../content/types';
import { ROAD_TIERS } from '../content/roadTiers';
import type { Building, Tile, WorldMap } from '../world/types';
import type { SimSpeed } from '../simulation/Clock';
import { TOOLS, type ToolId } from './tools';

export interface MenuState {
  mode: GameMode;
  difficulty: DifficultyId;
  seed: string;
  hasSave: boolean;
}

export interface HudState {
  mode: GameMode;
  difficulty: DifficultyId;
  seedLabel: string;
  money: number;
  paused: boolean;
  speed: SimSpeed;
  simTime: number;
  population: number;
  buildingCount: number;
  unlockedPercent: number;
  notice: string | null;
  tool: ToolId;
  tier: number;
  maxUnlockedTier: number;
  townLevel: number;
  activeVehicles: number;
  completedTrips: number;
  failedTrips: number;
  congestion: number;
  graphics: 'low' | 'medium' | 'high';
}

export interface SelectionInfo {
  kind: 'tile' | 'building';
  tile?: Tile;
  building?: Building;
  road?: {
    tier: number;
    structure?: string;
    mode: string;
    oneWayDir: string | null;
    signal: boolean;
    signalPhaseSec?: number;
    stopSign: boolean;
    yieldSign: boolean;
    noEntry: boolean;
    speedLimit: number;
    occupancy?: number;
    capacity?: number;
  } | null;
  rail?: {
    signal: boolean;
    connections: number;
  } | null;
}

export interface UIHandlers {
  onNewGame: (opts: { mode: GameMode; difficulty: DifficultyId; seed: string }) => void;
  onContinue: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: SimSpeed) => void;
  onBackToMenu: () => void;
  onRegenerateSeed: () => string;
  onResetCamera: () => void;
  onToolChange: (tool: ToolId) => void;
  onTierChange: (tier: number) => void;
  onExpandTerritory: () => void;
  onSave: () => void;
  onLoad: () => void;
  onExport: () => void;
  onImport: () => void;
  onResetSave: () => void;
  onSetGraphics: (g: 'low' | 'medium' | 'high') => void;
}

export class UIManager {
  private readonly root: HTMLElement;
  private handlers: UIHandlers;
  private menuState: MenuState;
  private hudState: HudState | null = null;
  private selection: SelectionInfo | null = null;
  private screen: 'menu' | 'game' = 'menu';
  private toastTimer: number | null = null;
  private graphics: 'low' | 'medium' | 'high' = 'medium';

  constructor(root: HTMLElement, handlers: UIHandlers, initialMenu: MenuState) {
    this.root = root;
    this.handlers = handlers;
    this.menuState = { ...initialMenu };
  }

  mount(): void {
    this.render();
  }

  setScreen(screen: 'menu' | 'game'): void {
    this.screen = screen;
    this.render();
  }

  getScreen(): 'menu' | 'game' {
    return this.screen;
  }

  setGraphics(g: 'low' | 'medium' | 'high'): void {
    this.graphics = g;
  }
  getGraphics(): 'low' | 'medium' | 'high' { return this.graphics; }

  updateMenuState(patch: Partial<MenuState>): void {
    this.menuState = { ...this.menuState, ...patch };
    if (this.screen === 'menu') this.render();
  }

  updateHud(state: HudState): void {
    this.hudState = state;
    if (this.screen === 'game') this.patchHud();
  }

  setSelection(selection: SelectionInfo | null): void {
    this.selection = selection;
    if (this.screen === 'game') this.patchInspector();
  }

  showToast(message: string, tone: 'info' | 'warn' | 'good' = 'info'): void {
    let el = this.root.querySelector<HTMLDivElement>('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      this.root.appendChild(el);
    }
    el.textContent = message;
    el.dataset.tone = tone;
    el.classList.add('show');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el?.classList.remove('show');
    }, 2600);
  }

  private render(): void {
    if (this.screen === 'menu') {
      this.renderMenu();
    } else {
      this.renderGameShell();
      this.patchHud();
      this.patchInspector();
    }
  }

  private renderMenu(): void {
    const { mode, difficulty, seed, hasSave } = this.menuState;
    const modeCards = GAME_MODES.map((m) => {
      const selected = m.id === mode ? 'selected' : '';
      return `
        <button class="choice-card ${selected}" data-action="set-mode" data-mode="${m.id}" aria-pressed="${m.id === mode}">
          <span class="choice-card-label">${m.label}</span>
          <span class="choice-card-desc">${m.description}</span>
        </button>`;
    }).join('');

    const diffCards = (Object.values(DIFFICULTY_CONFIGS)).map((d) => {
      const selected = d.id === difficulty ? 'selected' : '';
      return `
        <button class="pill ${selected}" data-action="set-difficulty" data-difficulty="${d.id}" aria-pressed="${d.id === difficulty}">
          ${d.label}
        </button>`;
    }).join('');

    const diff = DIFFICULTY_CONFIGS[difficulty];

    this.root.innerHTML = `
      <div class="menu-screen">
        <div class="menu-backdrop"></div>
        <div class="menu-panel">
          <div class="menu-brand">
            <p class="kicker">TRANSPORT NETWORK SIM</p>
            <h1 class="menu-title">ROUTEBOUND</h1>
            <p class="menu-tagline">Build the routes. Untangle the traffic. Keep the town moving.</p>
          </div>

          <div class="menu-section">
            <div class="section-head">
              <span class="section-num">1</span>
              <h2>Choose a mode</h2>
            </div>
            <div class="choice-row">
              ${modeCards}
            </div>
          </div>

          <div class="menu-section">
            <div class="section-head">
              <span class="section-num">2</span>
              <h2>Difficulty</h2>
            </div>
            <div class="pill-row">${diffCards}</div>
            <p class="difficulty-note" id="difficulty-note">${diff.description}</p>
          </div>

          <div class="menu-section">
            <div class="section-head">
              <span class="section-num">3</span>
              <h2>Map seed</h2>
            </div>
            <div class="seed-row">
              <input id="seed-input" class="seed-input" type="text" maxlength="40" value="${escapeHtml(seed)}" placeholder="Enter a seed (e.g. harbour-7)" />
              <button class="btn btn-secondary" data-action="random-seed" type="button" title="Generate a random seed">Randomize</button>
            </div>
            <p class="seed-hint">Same seed + same settings = same map.</p>
          </div>

          <div class="menu-section">
            <div class="section-head">
              <span class="section-num">4</span>
              <h2>Graphics</h2>
            </div>
            <div class="pill-row" id="graphics-row">
              <button class="pill ${this.graphics === 'low' ? 'selected' : ''}" data-action="set-graphics" data-graphics="low" type="button">Low</button>
              <button class="pill ${this.graphics === 'medium' ? 'selected' : ''}" data-action="set-graphics" data-graphics="medium" type="button">Medium</button>
              <button class="pill ${this.graphics === 'high' ? 'selected' : ''}" data-action="set-graphics" data-graphics="high" type="button">High</button>
            </div>
            <p class="difficulty-note">Lower graphics improves performance on weaker devices.</p>
          </div>

          <div class="menu-actions">
            <button class="btn btn-primary" data-action="new-game" type="button">
              <span class="btn-icon" aria-hidden="true">▶</span> New Game
            </button>
            <button class="btn btn-secondary" data-action="continue" type="button" ${hasSave ? '' : 'disabled'} title="${hasSave ? 'Continue your saved game' : 'No saved game yet'}">
              Continue
            </button>
          </div>
          <div class="menu-actions secondary-actions">
            <button class="btn btn-secondary btn-small" data-action="import-save" type="button">Import Save</button>
            <button class="btn btn-secondary btn-small" data-action="reset-save" type="button" ${hasSave ? '' : 'disabled'}>Reset Save</button>
          </div>
          <p class="menu-footnote">Tip: pick Multimodal to get roads + rail + ships. Roads auto-connect when placed next to each other. Autosave is local to this browser.</p>
        </div>
        <div class="menu-vignette"></div>
      </div>
    `;

    this.bindMenuEvents();
  }

  private bindMenuEvents(): void {
    this.root.querySelectorAll<HTMLElement>('[data-action="set-mode"]').forEach((el) => {
      el.addEventListener('click', () => {
        const m = el.dataset.mode as GameMode;
        if (m) { this.menuState.mode = m; this.renderMenu(); }
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-action="set-difficulty"]').forEach((el) => {
      el.addEventListener('click', () => {
        const d = el.dataset.difficulty as DifficultyId;
        if (d) { this.menuState.difficulty = d; this.renderMenu(); }
      });
    });
    this.root.querySelector<HTMLInputElement>('#seed-input')?.addEventListener('input', (e) => {
      this.menuState.seed = (e.target as HTMLInputElement).value;
    });
    this.root.querySelector('[data-action="random-seed"]')?.addEventListener('click', () => {
      this.menuState.seed = this.handlers.onRegenerateSeed();
      this.renderMenu();
    });
    this.root.querySelector('[data-action="new-game"]')?.addEventListener('click', () => {
      const seed = this.menuState.seed.trim() || this.handlers.onRegenerateSeed();
      this.menuState.seed = seed;
      this.handlers.onNewGame({ mode: this.menuState.mode, difficulty: this.menuState.difficulty, seed });
    });
    this.root.querySelector('[data-action="continue"]')?.addEventListener('click', () => {
      if (this.menuState.hasSave) this.handlers.onContinue();
    });
    this.root.querySelector('[data-action="import-save"]')?.addEventListener('click', () => this.handlers.onImport());
    this.root.querySelector('[data-action="reset-save"]')?.addEventListener('click', () => this.handlers.onResetSave());
    this.root.querySelectorAll<HTMLElement>('[data-action="set-graphics"]').forEach((el) => {
      el.addEventListener('click', () => {
        const g = el.dataset.graphics as 'low' | 'medium' | 'high';
        if (g) {
          this.graphics = g;
          this.handlers.onSetGraphics(g);
          this.renderMenu();
        }
      });
    });
  }

  private renderGameShell(): void {
    const tierButtons = ROAD_TIERS.map((t) => `
      <button class="tier-btn" data-action="set-tier" data-tier="${t.index}" title="${t.name} — $${t.buildCostPerTile}/tile, ${t.speedLimitKph}kph, ${t.lanes} lane(s)">
        <span class="tier-swatch" style="background:${tierColor(t.index)}"></span>
        <span class="tier-num">${t.index + 1}</span>
        <span class="tier-name">${t.shortName}</span>
        <span class="tier-lock" aria-hidden="true">🔒</span>
      </button>
    `).join('');

    const mode = this.hudState?.mode ?? this.menuState.mode;
    const visibleTools = TOOLS.filter(t => {
      if (t.group === 'rail' || t.group === 'sea') return mode === 'multimodal';
      return true;
    });
    const toolButtons = visibleTools.map((t) => `
      <button class="tool-btn" data-action="set-tool" data-tool="${t.id}" title="${t.hint}">
        <span class="tool-icon">${t.icon}</span>
        <span class="tool-label">${t.label}</span>
      </button>
    `).join('');

    this.root.innerHTML = `
      <div class="game-ui">
        <header class="hud-top">
          <div class="hud-brand">
            <button class="hud-brand-btn" data-action="back-menu" title="Back to main menu" aria-label="Back to main menu">
              <span class="hud-logo">← Menu</span>
            </button>
            <div class="hud-brand-text">
              <span class="hud-title">ROUTEBOUND</span>
              <span class="hud-sub" id="hud-mode-label">—</span>
            </div>
          </div>

          <div class="hud-stats">
            <div class="stat-pill" title="Treasury"><span class="stat-icon">💰</span><span class="stat-value" id="hud-money">$0</span></div>
            <div class="stat-pill" title="Town level (grows with deliveries)"><span class="stat-icon">⭐</span><span class="stat-value" id="hud-level">Lv 1</span></div>
            <div class="stat-pill" title="Buildings"><span class="stat-icon">🏘️</span><span class="stat-value" id="hud-buildings">0</span></div>
            <div class="stat-pill" title="Population"><span class="stat-icon">👥</span><span class="stat-value" id="hud-pop">0</span></div>
            <div class="stat-pill" title="Completed trips"><span class="stat-icon">📦</span><span class="stat-value" id="hud-trips">0</span></div>
            <div class="stat-pill" title="Congestion"><span class="stat-icon">🚦</span><span class="stat-value" id="hud-congestion">0%</span></div>
          </div>

          <div class="hud-clock">
            <div class="time-readout" id="hud-time">Day 1  06:00</div>
            <div class="speed-controls" aria-label="Simulation speed">
              <button class="speed-btn" data-action="toggle-pause" id="btn-pause" aria-pressed="true" title="Pause/Resume (Space)">⏸</button>
              <button class="speed-btn" data-action="set-speed" data-speed="1" id="btn-speed-1" title="Speed 1x">1×</button>
              <button class="speed-btn" data-action="set-speed" data-speed="2" id="btn-speed-2" title="Speed 2x">2×</button>
              <button class="speed-btn" data-action="set-speed" data-speed="3" id="btn-speed-3" title="Speed 3x">3×</button>
            </div>
          </div>
        </header>

        <aside class="inspector" id="inspector-panel">
          <div class="inspector-head">
            <span class="inspector-title">Inspector</span>
            <span class="inspector-hint" id="inspector-hint">Click a tile or building</span>
          </div>
          <div class="inspector-body" id="inspector-body">
            <p class="muted">Nothing selected yet. Click the map to inspect terrain, buildings, or roads.</p>
          </div>
        </aside>

        <div class="toolbar" id="toolbar">
          <div class="toolbar-section">
            <div class="toolbar-label">Tools</div>
            <div class="tool-row" id="tool-row">${toolButtons}</div>
          </div>
          <div class="toolbar-section tier-section" id="tier-section">
            <div class="toolbar-label">Road tier</div>
            <div class="tier-row" id="tier-row">${tierButtons}</div>
          </div>
          <div class="toolbar-status" id="toolbar-status">
            <span id="tool-hint">Inspect: click tiles or buildings.</span>
            <span id="tool-status" class="tool-status"></span>
          </div>
        </div>

        <div class="hud-bottom">
          <div class="hud-hints">
            <span><kbd>Drag</kbd> pan</span>
            <span><kbd>Scroll</kbd> zoom</span>
            <span><kbd>Q</kbd>/<kbd>E</kbd> rotate</span>
            <span><kbd>Space</kbd> pause</span>
            <span><kbd>1-3</kbd> speed</span>
            <span><kbd>R</kbd> reset cam</span>
          </div>
          <div class="hud-actions">
            <button class="btn btn-secondary btn-small" data-action="expand-territory" id="btn-expand" title="Unlock more territory for a cost">Expand territory</button>
            <button class="btn btn-secondary btn-small" data-action="cycle-graphics" id="btn-graphics" title="Change graphics quality">Graphics: Med</button>
            <button class="btn btn-secondary btn-small" data-action="save-game" title="Save game locally">Save</button>
            <button class="btn btn-secondary btn-small" data-action="export-save" title="Export save as JSON">Export</button>
            <button class="btn btn-secondary btn-small" data-action="import-save" title="Import save JSON">Import</button>
            <button class="btn btn-secondary btn-small" data-action="toggle-help" title="Show controls and tips">Help</button>
          </div>
        </div>
        <div class="help-panel" id="help-panel" style="display:none">
          <div class="help-card">
            <div class="help-head"><strong>How to play</strong><button class="btn btn-secondary btn-small" data-action="toggle-help">Close</button></div>
            <ul class="help-list">
              <li><b>Goal:</b> Connect buildings with roads so vehicles can deliver goods/passengers. Deliveries earn money.</li>
              <li><b>Draw roads:</b> Pick <b>Build Road</b> + a road tier, then <b>click and drag</b> on land to draw. Roads auto-connect to nearby roads.</li>
              <li><b>Why can't I build?</b> Locked/dark territory, water (use bridge by building on shallow water), steep rock/mountain (tunnel auto-applies), or not enough money. The game will show the reason.</li>
              <li><b>Bridges/Tunnels:</b> Build Road on shallow water = bridge (costs more). Build on steep rock/mountain = tunnel (costs more).</li>
              <li><b>Traffic controls:</b> Signals, Stop/Yield/No Entry, One-way, Speed limit, and Turns presets help reduce jams.</li>
              <li><b>Multimodal mode:</b> You get roads + a starter <b>Central Station</b> (rail) and <b>Harbours</b> (sea). Build rail tracks to connect stations; use Sea Route to connect harbours with water waypoints.</li>
              <li><b>Progression:</b> Complete deliveries to earn money and unlock higher road tiers. Expand territory when you need space.</li>
              <li><b>Shortcuts:</b> Space pause, 1/2/3 speed, B build road, U upgrade, X demolish, I inspect, R reset camera, Q/E rotate, drag to draw roads.</li>
            </ul>
          </div>
        </div>
      </div>
    `;

    this.bindGameEvents();
  }

  private bindGameEvents(): void {
    this.root.querySelector('[data-action="back-menu"]')?.addEventListener('click', () => this.handlers.onBackToMenu());
    this.root.querySelector('[data-action="toggle-pause"]')?.addEventListener('click', () => this.handlers.onTogglePause());
    this.root.querySelectorAll<HTMLElement>('[data-action="set-speed"]').forEach((el) => {
      el.addEventListener('click', () => {
        const s = Number(el.dataset.speed) as SimSpeed;
        if (s === 1 || s === 2 || s === 3) this.handlers.onSetSpeed(s);
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-action="set-tool"]').forEach((el) => {
      el.addEventListener('click', () => {
        const tool = el.dataset.tool as ToolId;
        if (tool) this.handlers.onToolChange(tool);
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-action="set-tier"]').forEach((el) => {
      el.addEventListener('click', () => {
        const tier = Number(el.dataset.tier);
        if (!Number.isNaN(tier)) this.handlers.onTierChange(tier);
      });
    });
    this.root.querySelector('[data-action="expand-territory"]')?.addEventListener('click', () => this.handlers.onExpandTerritory());
    this.root.querySelectorAll('[data-action="save-game"]').forEach(el => el.addEventListener('click', () => this.handlers.onSave()));
    this.root.querySelectorAll('[data-action="export-save"]').forEach(el => el.addEventListener('click', () => this.handlers.onExport()));
    this.root.querySelectorAll('[data-action="import-save"]').forEach(el => el.addEventListener('click', () => this.handlers.onImport()));
    this.root.querySelectorAll('[data-action="toggle-help"]').forEach(el => el.addEventListener('click', () => this.toggleHelp()));
    this.root.querySelector('[data-action="cycle-graphics"]')?.addEventListener('click', () => {
      const order: Array<'low'|'medium'|'high'> = ['low','medium','high'];
      const idx = order.indexOf(this.graphics);
      const next = order[(idx + 1) % order.length];
      this.graphics = next;
      this.handlers.onSetGraphics(next);
      this.patchHud();
    });
  }

  private patchHud(): void {
    if (!this.hudState) return;
    const s = this.hudState;
    const modeLabel = `${s.mode === 'road' ? 'Road Network' : 'Multimodal Network'} · ${capitalize(s.difficulty)} · Seed ${s.seedLabel}`;
    setText(this.root, '#hud-mode-label', modeLabel);
    setText(this.root, '#hud-money', `$${Math.floor(s.money).toLocaleString()}`);
    setText(this.root, '#hud-level', `Lv ${s.townLevel}`);
    setText(this.root, '#hud-buildings', String(s.buildingCount));
    setText(this.root, '#hud-pop', String(s.population));
    setText(this.root, '#hud-trips', `${s.completedTrips} (${s.failedTrips} fail)`);
    setText(this.root, '#hud-congestion', `${Math.round(s.congestion * 100)}%`);
    setText(this.root, '#hud-time', formatSimTime(s.simTime));
    const gBtn = this.root.querySelector<HTMLButtonElement>('#btn-graphics');
    if (gBtn) gBtn.textContent = `Graphics: ${s.graphics === 'low' ? 'Low' : s.graphics === 'high' ? 'High' : 'Med'}`;

    const pauseBtn = this.root.querySelector<HTMLButtonElement>('#btn-pause');
    if (pauseBtn) {
      pauseBtn.textContent = s.paused ? '▶' : '⏸';
      pauseBtn.setAttribute('aria-pressed', String(s.paused));
      pauseBtn.classList.toggle('active', s.paused);
      pauseBtn.title = s.paused ? 'Resume (Space)' : 'Pause (Space)';
    }
    [1, 2, 3].forEach((n) => {
      const btn = this.root.querySelector<HTMLButtonElement>(`#btn-speed-${n}`);
      if (btn) {
        const active = !s.paused && s.speed === n;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    });

    // Tool active states
    this.root.querySelectorAll<HTMLElement>('[data-action="set-tool"]').forEach((el) => {
      const active = el.dataset.tool === s.tool;
      el.classList.toggle('active', active);
      el.setAttribute('aria-pressed', String(active));
    });
    this.root.querySelectorAll<HTMLElement>('[data-action="set-tier"]').forEach((el) => {
      const tier = Number(el.dataset.tier);
      const active = tier === s.tier;
      const locked = tier > s.maxUnlockedTier;
      el.classList.toggle('active', active);
      el.classList.toggle('locked', locked);
      el.setAttribute('aria-pressed', String(active));
      el.setAttribute('aria-disabled', String(locked));
      (el as HTMLButtonElement).disabled = locked;
      el.title = locked
        ? `${ROAD_TIERS[tier]?.name ?? 'Road'} (LOCKED — complete more deliveries to unlock)`
        : `${ROAD_TIERS[tier]?.name ?? 'Road'} — $${ROAD_TIERS[tier]?.buildCostPerTile ?? '?'}/tile, ${ROAD_TIERS[tier]?.speedLimitKph ?? '?'}kph, ${ROAD_TIERS[tier]?.lanes ?? '?'} lane(s)`;
    });

    const toolDef = TOOLS.find((t) => t.id === s.tool);
    const tierDef = ROAD_TIERS[s.tier];
    const hint = toolDef
      ? (s.tool === 'build_road' && tierDef
          ? `Build: ${tierDef.name} ($${tierDef.buildCostPerTile}/tile). Click or click+drag to draw roads. Roads auto-connect. Water=bridge, rock mountain=tunnel.`
          : toolDef.hint)
      : '';
    setText(this.root, '#tool-hint', hint);
    const status = this.root.querySelector<HTMLElement>('#tool-status');
    if (status) status.textContent = s.mode === 'multimodal' ? 'Multimodal: roads + rail + sea active' : 'Road mode';

    // Show tier section only when building/upgrading
    const tierSection = this.root.querySelector<HTMLElement>('#tier-section');
    if (tierSection) {
      tierSection.style.display = (s.tool === 'build_road' || s.tool === 'upgrade') ? '' : 'none';
    }
  }

  toggleHelp(show?: boolean): void {
    const panel = this.root.querySelector<HTMLElement>('#help-panel');
    if (!panel) return;
    if (typeof show === 'boolean') panel.style.display = show ? 'block' : 'none';
    else panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  }

  private patchInspector(): void {
    const body = this.root.querySelector<HTMLElement>('#inspector-body');
    const hint = this.root.querySelector<HTMLElement>('#inspector-hint');
    if (!body || !hint) return;

    if (!this.selection) {
      hint.textContent = 'Click a tile or building';
      body.innerHTML = `<p class="muted">Nothing selected yet. Click the map to inspect terrain, buildings, or roads.</p>`;
      return;
    }

    if (this.selection.kind === 'building' && this.selection.building) {
      const b = this.selection.building;
      hint.textContent = 'Building';
      const overloadPct = Math.round((b.overload ?? 0) * 100);
      const overloadLabel = overloadPct >= 70 ? `<span class="status-bad">High (${overloadPct}%)</span>` : overloadPct >= 30 ? `<span class="status-warn">${overloadPct}%</span>` : `<span class="status-good">${overloadPct}%</span>`;
      const kindLabel = formatTerrain(b.kind);
      const isStation = b.kind === 'passenger_station' || b.kind === 'freight_station';
      const isHarbor = b.kind === 'harbor';
      const accessHint = isStation
        ? `Access point: (${b.accessTileX}, ${b.accessTileY}). Connect road for access and rail track adjacent to this point to run trains.`
        : isHarbor
        ? `Access point: (${b.accessTileX}, ${b.accessTileY}). Starter harbour (functional). Connect road for access. Sea route editing comes in Phase 5.`
        : `Access point: (${b.accessTileX}, ${b.accessTileY}). Connect a road adjacent to this point to serve this building.`;
      body.innerHTML = `
        <div class="insp-row"><span class="insp-label">Name</span><span class="insp-value">${escapeHtml(b.name)}</span></div>
        <div class="insp-row"><span class="insp-label">Type</span><span class="insp-value">${escapeHtml(kindLabel)}</span></div>
        <div class="insp-row"><span class="insp-label">Size</span><span class="insp-value">${b.width}×${b.height} tiles</span></div>
        <div class="insp-row"><span class="insp-label">Capacity</span><span class="insp-value">${b.capacity}</span></div>
        <div class="insp-row"><span class="insp-label">Storage</span><span class="insp-value">${b.storage.toFixed(1)} / ${b.capacity}</span></div>
        <div class="insp-row"><span class="insp-label">Overload</span><span class="insp-value">${overloadLabel}</span></div>
        <div class="insp-row"><span class="insp-label">Demand</span><span class="insp-value">${b.demandRate.toFixed(1)}/min</span></div>
        <div class="insp-row"><span class="insp-label">Status</span><span class="insp-value">${b.active ? '<span class="status-good">Active</span>' : '<span class="status-bad">Inactive</span>'}</span></div>
        <p class="muted small" style="margin-top:10px">${escapeHtml(accessHint)}</p>
      `;
      return;
    }

    if (this.selection.kind === 'tile' && this.selection.tile) {
      const t = this.selection.tile;
      hint.textContent = `Tile (${t.x}, ${t.y})`;
      const flags: string[] = [];
      if (t.unlocked) flags.push('Unlocked'); else flags.push('Locked');
      if (t.buildable) flags.push('Buildable');
      if (t.waterDepth > 0) flags.push('Water');
      if (t.roadId) flags.push('Road');
      if (t.buildingId) flags.push('Building');

      let roadHtml = '';
      if (this.selection.road) {
        const r = this.selection.road;
        const tier = ROAD_TIERS[r.tier];
        const occ = r.occupancy ?? 0;
        const cap = r.capacity ?? 0;
        const occLabel = cap > 0 ? `${occ}/${cap}` : `${occ}`;
        const congestion = cap > 0 && occ >= cap ? ' <span class="status-bad">(congested)</span>' : cap > 0 && occ >= Math.max(1, cap - 1) ? ' <span class="status-warn">(busy)</span>' : '';
        roadHtml = `
          <div class="insp-divider"></div>
          <div class="insp-row"><span class="insp-label">Road</span><span class="insp-value">${escapeHtml(tier?.name ?? 'Road')}</span></div>
          <div class="insp-row"><span class="insp-label">Structure</span><span class="insp-value">${escapeHtml(r.structure ?? 'normal')}</span></div>
          <div class="insp-row"><span class="insp-label">Mode</span><span class="insp-value">${r.mode === 'one_way' ? `One-way ${r.oneWayDir ?? ''}` : 'Two-way'}</span></div>
          <div class="insp-row"><span class="insp-label">Speed</span><span class="insp-value">${r.speedLimit} kph</span></div>
          <div class="insp-row"><span class="insp-label">Traffic</span><span class="insp-value">${occLabel}${congestion}</span></div>
          <div class="insp-row"><span class="insp-label">Signal</span><span class="insp-value">${r.signal ? `Yes (${r.signalPhaseSec ?? 6}s phases)` : 'No'}</span></div>
          <div class="insp-row"><span class="insp-label">Signs</span><span class="insp-value">${[r.stopSign ? 'Stop' : '', r.yieldSign ? 'Yield' : '', r.noEntry ? 'No entry' : ''].filter(Boolean).join(', ') || 'None'}</span></div>
        `;
      }

      let railHtml = '';
      if (this.selection.rail) {
        const rr = this.selection.rail;
        railHtml = `
          <div class="insp-divider"></div>
          <div class="insp-row"><span class="insp-label">Rail</span><span class="insp-value">Track</span></div>
          <div class="insp-row"><span class="insp-label">Connections</span><span class="insp-value">${rr.connections}</span></div>
          <div class="insp-row"><span class="insp-label">Rail signal</span><span class="insp-value">${rr.signal ? 'Yes' : 'No'}</span></div>
        `;
      }
      body.innerHTML = `
        <div class="insp-row"><span class="insp-label">Terrain</span><span class="insp-value">${formatTerrain(t.terrain)}</span></div>
        <div class="insp-row"><span class="insp-label">Elevation</span><span class="insp-value">${t.elevation.toFixed(2)}</span></div>
        <div class="insp-row"><span class="insp-label">Slope</span><span class="insp-value">${t.slope.toFixed(2)}</span></div>
        <div class="insp-row"><span class="insp-label">Water depth</span><span class="insp-value">${t.waterDepth > 0 ? t.waterDepth.toFixed(2) : '—'}</span></div>
        <div class="insp-row"><span class="insp-label">Flags</span><span class="insp-value">${flags.join(', ')}</span></div>
        ${roadHtml}
        ${railHtml}
      `;
      return;
    }
  }
}

function setText(root: HTMLElement, selector: string, value: string): void {
  const el = root.querySelector<HTMLElement>(selector);
  if (el && el.textContent !== value) el.textContent = value;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function capitalize(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }
function formatTerrain(t: string): string { return t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()); }
function tierColor(tier: number): string {
  const colors = ['#c7b28a','#9c9488','#7f8791','#6f7680','#525861','#3f454d','#2f7dbb','#1f4ea8'];
  return colors[tier] ?? '#888';
}

function formatSimTime(simSeconds: number): string {
  const totalMinutes = Math.floor(simSeconds) + 6 * 60;
  const day = Math.floor(totalMinutes / (24 * 60)) + 1;
  const minutesInDay = totalMinutes % (24 * 60);
  const hh = Math.floor(minutesInDay / 60);
  const mm = minutesInDay % 60;
  return `Day ${day}  ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
