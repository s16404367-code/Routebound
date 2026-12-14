# Test Report — ROUTEBOUND

## Phase 0 — Baseline (2026-12-14)

### Environment
- Node: `v20.20.2`
- npm: `10.8.2`
- Python: `3.13.18`
- OS/sandbox: Linux sandbox (Arena workspace)
- Sculta: `sculta 0.4.6 (WASM)` available via `npx -y sculta-3d`

### Workspace audit
- Command: `ls -la /home/user && find /home/user -maxdepth 3 ...`
- Result: workspace contained only uploaded brief files under `/home/user/uploads/` (`MASTER_PROMPT.md`, `PROJECT_BRIEF.md`, `README.md`, `AGENT_SETUP_AND_REFERENCES.md`, `GITHUB_TEST_AND_ACCEPTANCE_CHECKLIST.md`). No existing game source.

### Baseline run
- No existing app to run. No baseline failures to record (greenfield scaffold).

## Subsequent phases
(Commands, outputs, and manual smoke evidence will be appended as each phase is implemented and verified.)

## Phase 0 — Scaffold verification (2026-12-14)

### Install
Command:
```bash
cd /home/user/routebound && npm install
```
Result (tail):
- `added 52 packages, and audited 53 packages in 16s`
- `6 vulnerabilities (3 moderate, 1 high, 2 critical)` in transitive dev deps (npm audit report not auto-fixed to avoid breaking changes).

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS (`tsc --noEmit` exited 0). Initial run failed because `vite.config.ts` reads `process.env.BASE_PATH` and `@types/node` was missing; fixed by adding `@types/node` devDependency and `"node"` to tsconfig types. Re-run passed.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 1 passed (1)
- Tests: 6 passed (6) (`tests/rng.test.ts` — deterministic seed normalization/sequence/bounds/fork)

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `vite v5.4.21 building for production...`
- `✓ 6 modules transformed`
- `dist/index.html` 1.32 kB (gzip 0.64 kB)
- `dist/assets/index-QNP2FiLA.css` 1.71 kB (gzip 0.80 kB)
- `dist/assets/index-Bz69bsy5.js` 3.42 kB (gzip 1.54 kB)
- `dist/assets/three-DF2XcSGp.js` 465.83 kB (gzip 116.99 kB) — Three.js vendor chunk (expected)
- `✓ built in 1.37s`

### GitHub Pages base-path build
Command:
```bash
BASE_PATH=/routebound/ npm run build
```
Result: PASS. `dist/index.html` references assets under `/routebound/assets/...` (verified by inspection). Favicon remains relative (`./favicon.svg`), which resolves correctly under the repo subpath.

### Preview smoke (production build)
Command:
```bash
BASE_PATH=/routebound/ npx vite preview --host 127.0.0.1 --port 4173 --strictPort
# then Playwright Chromium smoke (headless) against http://127.0.0.1:4173/routebound/
```
Result: PASS (after correcting a stale preview process on port 4173 from an earlier manual check).
- HTTP 200
- document title: `ROUTEBOUND`
- H1: `ROUTEBOUND`
- canvas count: 1
- page errors: none
- Screenshot: `docs/screenshots/phase0-shell.png`
- Note: Playwright headless logged WebGL "GPU stall due to ReadPixels" warnings (software-renderer/headless artifact), not application errors.

### Baseline status
Phase 0 scaffold is runnable and build-verified. No gameplay systems implemented yet (only a Three.js shell + boot overlay).

## Phase 1 — Playable world foundation (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS (`tsc --noEmit` exit 0).

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 3 passed (3)
- Tests: 20 passed (20)
- Files:
  - `tests/rng.test.ts` (6) — seed normalization, deterministic sequence, bounds, fork determinism
  - `tests/world.test.ts` (8) — deterministic generation, different seeds differ, land+water present, water/land classification, buildable terrain invariant, buildings on valid unlocked land, unlocked center/buildable area, difficulty affects starting territory
  - `tests/clock.test.ts` (6) — pause stops time, 1x/2x/3x speed scaling, pause/resume, accumulator

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `dist/index.html` 1.32 kB gzip 0.65 kB
- `dist/assets/index-DVZXlw-R.css` 10.09 kB gzip 2.91 kB
- `dist/assets/index-BDq9LOKF.js` 42.22 kB gzip 13.96 kB
- `dist/assets/three-s88Y9xAq.js` 472.29 kB gzip 118.95 kB
- ✓ built in 1.31s

### Browser smoke (Playwright Chromium headless, production preview)
Command:
```bash
npm run build
npx vite preview --host 0.0.0.0 --port 4173 --strictPort
# Playwright script: load menu, start new game, click map, test speed/pause, back to menu
```
Result: PASS
- Menu loaded: title `ROUTEBOUND`, New Game button present, Continue disabled (no save).
- New Game (Road Network / Medium / default seed): HUD showed `$2,800`, 8 buildings, pop 40, territory 7%, mode label correct.
- Map click selected a building; inspector showed name/type/size/capacity/demand/status.
- Speed 2 button active after click; pause toggle active after click.
- Back-to-menu worked.
- Multimodal + Hard + custom seed (`test-seed-99`): HUD showed `$1,800`, 5 buildings, correct mode label.
- Keyboard shortcuts verified: `3` speed 3, `Space` pause, `1` speed 1, `E` rotate.
- Mobile viewport (390x740) menu+game rendered without errors.
- PAGE ERRORS: none. CONSOLE ERRORS: none (only headless WebGL GPU-stall warnings).

Screenshots:
- `docs/screenshots/phase1-menu.png`
- `docs/screenshots/phase1-game.png`
- `docs/screenshots/phase1-selected.png`
- `docs/screenshots/phase1-zoomed.png`
- `docs/screenshots/phase1-menu-multimodal-hard.png`
- `docs/screenshots/phase1-game-multimodal-hard.png`
- `docs/screenshots/phase1-rotated.png`
- `docs/screenshots/phase1-mobile-menu.png`
- `docs/screenshots/phase1-mobile-game.png`

### Notes
- Vite preview initially blocked the e2b preview host (`allowedHosts`); fixed by setting `server.allowedHosts: true` and `preview.allowedHosts: true` in `vite.config.ts`.
- No road/rail/sea simulation yet (Phase 2+). The clock and speed controls are real and affect sim time.

## Phase 2 — Road gameplay slice (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 7 passed (7)
- Tests: 36 passed (36)
- New/expanded coverage this phase:
  - `tests/road.test.ts` (8) — road placement/connectivity, blocked placement (water/building/locked), upgrade/demolish cost+refund, pathfinding, no-path case, one-way restriction, lane-connector turn restrictions (directional), building connection detection
  - `tests/traffic.test.ts` (5) — connected buildings spawn/complete trips and earn money, no-route/isolated cases do not award false rewards, one-way blocked routing, congestion stats coherence
  - `tests/signal.test.ts` (2) — signal toggle/store, sim runs with signals present (no deadlock/crash)
  - `tests/difficulty.test.ts` (1) — easy/medium/hard values materially different

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `dist/index.html` 1.32 kB gzip 0.64 kB
- `dist/assets/index-BlEPLt1U.css` 12.31 kB gzip 3.28 kB
- `dist/assets/index-DvF1EZoB.js` 72.29 kB gzip 23.21 kB
- `dist/assets/three-DewYsy0i.js` 496.40 kB gzip 126.04 kB

### Browser smoke (Playwright Chromium headless, production preview)
Scenarios executed:
1. **Menu/start + toolbar**: Easy mode started ($4200). Toolbar rendered with 10 tool buttons and 8 tier buttons. Build tool selectable.
2. **Road building via UI**: drag-placed roads on map; money decreased correctly ($4200 -> $3185). Inspector showed road details.
3. **Tools smoke**: signal and one-way tools applied to road tiles (state confirmed via app state: signal+one-way present). Stop-sign click missed target tile in automation (targeting issue, not confirmed tool failure).
4. **End-to-end delivery loop (clean)**: connected 5 buildings with road network (52 road tiles, 4 connected buildings). Ran sim at 3x. Result: money increased $4200 -> $4265, `completedTrips=1`, `totalEarned=65`, `activeTrips=2`, `activeVehicles=2`, `failedTrips=0`. Road count remained stable (52).
5. **Longer sim run**: manual tick/run produced completed passenger/cargo trips and earned money; vehicles moved along road graph (no teleport observed in state snapshots).

Console/page errors: none observed (only headless WebGL GPU-stall warnings).

Screenshots:
- `docs/screenshots/phase2-start.png`
- `docs/screenshots/phase2-roads.png`
- `docs/screenshots/phase2-inspect-road.png`
- `docs/screenshots/phase2-sim-running.png`
- `docs/screenshots/phase2-zoomed.png`
- `docs/screenshots/phase2-connected-roads.png`
- `docs/screenshots/phase2-sim-vehicles.png`
- `docs/screenshots/phase2-zoomed-vehicles.png`
- `docs/screenshots/phase2-delivery-loop.png`
- `docs/screenshots/phase2-tools.png`

### Notes / caveats
- A debug script that manually mutated internals produced a confusing money/road-count artifact; the clean end-to-end run confirmed the real loop is correct (money only increased by earnings, road count stable).
- Lane connector UI is preset-based (not a full per-movement editor yet).
- Signal timing is fixed default (no timing UI yet).
- No bridges/tunnels/roundabouts yet (Phase 3).

## Phase 3 — Bridge/tunnel increment (2026-12-14, partial)

### Checks
- `npm run typecheck` — PASS
- `npm test` — PASS (7 files, 36 tests) after updating bridge/tunnel placement rule (shallow water => bridge allowed when unlocked).
- `npm run build` — PASS

### Smoke
- Programmatic placement smoke (Playwright, production preview): bridge placed on shallow water (`structure=bridge`, cost 121) and tunnel placed on rock tile (`structure=tunnel`, cost 133). Screenshot: `docs/screenshots/phase3-bridge-tunnel.png`.
- No console/page errors observed.

### Remaining Phase 3 scope (not yet done)
- Fuller lane/junction control UI, turn restrictions priority polish, signal timing UI
- Building capacity/overload gameplay effects
- Territory expansion
- Road progression/unlock polish beyond basic trip-count gating
- Difficulty balancing pass
- More traffic info/queue visuals

## Phase 3 — Road management depth (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 8 passed (8)
- Tests: 39 passed (39)
- New Phase 3 coverage:
  - `tests/phase3.test.ts` (3) — speed limit override cycle/reset, territory expansion unlocks tiles/buildings, overloaded destination simulation remains coherent (no negative/NaN rewards)

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `dist/index.html` 1.32 kB gzip 0.64 kB
- `dist/assets/index-Cz8w2gL0.css` 12.50 kB gzip 3.33 kB
- `dist/assets/index-UJWtSdGZ.js` 79.92 kB gzip 25.31 kB
- `dist/assets/three-DewYsy0i.js` 496.40 kB gzip 126.04 kB

### Browser smoke (Playwright Chromium headless, production preview)
Scenarios executed:
1. **Territory expansion**: "Expand territory" button visible. Clicked once: money $4200 -> $3684, unlocked tiles 1020 -> 1804, buildings 8 -> 11, unlocked radius 18 -> 24. Terrain/buildings/roads rebuilt without console errors.
2. **Speed limit tool**: tool visible in toolbar; model cycle verified (50 -> 20 -> default). UI click on road tile applies tool (manual-model check PASS).
3. **Signal timing cycle**: placing signal then clicking again cycled phase duration 6s -> 9s (confirmed in state).
4. **No regressions observed**: page loaded, menu->Easy->New Game, road build/drag still works.

Console/page errors: none observed (only headless WebGL GPU-stall warnings).

Screenshots:
- `docs/screenshots/phase3-ui-smoke.png`
- `docs/screenshots/phase3-bridge-tunnel.png` (earlier Phase 3 bridge/tunnel increment)

### Remaining caveats (Phase 3 scope)
- Lane connectors are preset-based (no full per-movement graphical editor).
- No dynamic reroute when roads are removed mid-trip (stuck vehicles fail after timeout; no false reward).
- Roundabouts not implemented.
- Bridge/tunnel rules are automatic (shallow water / steep-rock) with cost multiplier; not a separate bridge/tunnel drawing mode.
- Building overload affects rewards and is shown in inspector; no map-overlay visualization.
- No pathfinding cache (small map).
- Dedicated red/green phase-blocking unit test still recommended.

## Phase 4 — Railway gameplay (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 9 passed (9)
- Tests: 42 passed (42)
- New Phase 4 coverage:
  - `tests/rail.test.ts` (3) — rail track route connects stations (path exists, track-only nodes), trains move only on rail tracks and complete station-to-station trips (earning money), block occupancy prevents train overlap and rail signal/switch mechanics operate.

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `dist/index.html` 1.32 kB gzip 0.64 kB
- `dist/assets/index-Cz8w2gL0.css` 12.50 kB gzip 3.33 kB
- `dist/assets/index-DGq0Cy1k.js` 96.41 kB gzip 29.38 kB
- `dist/assets/three-DewYsy0i.js` 496.40 kB gzip 126.04 kB

### Browser smoke (Playwright Chromium headless, production preview)
Scenarios executed:
1. **Multimodal mode UI**: mode selector shows Multimodal; rail tools visible (`Build Track`, `Remove Track`, `Rail Signal`, `Switch`). Road-mode check confirmed rail tools are hidden in Road Network mode.
2. **Starter structures**: Multimodal map generated with `Central Station` (passenger_station) and `Harbour Port` (harbor), both visible in map/building list.
3. **Rail connection + trains**: connected two stations by rail (20 track tiles). At 3x speed after 12s: `completed=1`, `activeTrains=1`, `failed=0`, `totalEarned=103`, money increased to $4303. No page/console errors.

Screenshots:
- `docs/screenshots/phase4-multimodal-rail.png`
- `docs/screenshots/phase4-trains-running.png`
- `docs/screenshots/phase4-road-mode-no-rail-tools.png`

### Notes / caveats
- Rail placement is tile-grid based (no spline curve editor).
- Switch preference is cycleable/stored but not fully enforced as hard turnout routing in path selection.
- Rail signals use simple timed red/green block logic; block occupancy prevents overlap.
- No in-game station placement tool yet (starter station exists; freight station supported in model/sim/tests).
- Rail bridges/tunnels not implemented; road/rail crossing is possible by placing track over road tile.
- Intermodal transfer is basic (stations are road-accessible and rail-connected; no full multi-leg passenger/cargo path chain).

## Phase 5 — Maritime gameplay (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 10 passed (10)
- Tests: 44 passed (44)
- New Phase 5 coverage:
  - `tests/sea.test.ts` (2) — sea route validation rejects land/invalid routes and accepts water segments; ships follow route waypoints and generate delivery income.

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `dist/index.html` 1.32 kB gzip 0.64 kB
- `dist/assets/index-Cz8w2gL0.css` 12.50 kB gzip 3.33 kB
- `dist/assets/index-oPNuyT11.js` 109.83 kB gzip  33.01 kB
- `dist/assets/three-uLVTqFl1.js` 496.40 kB gzip 126.04 kB

### Browser smoke (Playwright Chromium headless, production preview)
Scenarios executed:
1. **Multimodal sea setup**: 2 starter harbours present (`Harbour Port`, `North Dock`). Sea route/clear tools visible.
2. **Route creation + ship movement**: valid water route created programmatically through connected water component (49 waypoints). After 15s at 3x: ship spawned and moving (`activeShips=1`). No page/console errors.
3. **Delivery income**: short 2-waypoint route, 20s at 3x: `completedDeliveries=4`, `totalEarned=268`, money $4200 -> $4468.

Screenshots:
- `docs/screenshots/phase5-sea-route.png`

### Notes / caveats
- Two starter harbours are placed in Multimodal maps (to make routes possible by default); harbour placement prefers same water body.
- Sea route editor is functional but minimal (click harbour to start/end, click water to add/move, click waypoint to select/delete, clear last route/waypoint).
- Route validation checks waypoint water and sampled segment navigability; no advanced channel/path smoothing.
- One ship per route; no ship-collision simulation beyond separation by route.
- Port transfer is gameplay-impacting via ship delivery income; no full multi-leg cargo chain simulation.

## Phase 6 — Progression & product polish (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 11 passed (11)
- Tests: 48 passed (48)
- New Phase 6 coverage:
  - `tests/save.test.ts` (4) — save export/import round-trip, invalid/corrupted import rejection, storage adapter load + corrupted-storage recovery, payload shape validation.

### Production build
Command:
```bash
npm run build
```
Result: PASS
- `dist/index.html` 1.32 kB gzip 0.64 kB
- `dist/assets/index-D2LC9rPZ.css` 13.10 kB gzip 3.48 kB
- `dist/assets/index-CFCV7tGS.js` 120.64 kB gzip 35.73 kB
- `dist/assets/three-uLVTqFl1.js` 496.40 kB gzip 126.04 kB

### Browser smoke (Playwright Chromium headless, production preview)
Scenarios executed:
1. **Save + Continue**: started Easy game, placed 3 roads, saved. localStorage save existed (`roads=3,money=3333`). Reloaded page, Continue enabled, loaded save restored `money=3333, roads=3, mode=road, difficulty=easy, seed=signal-296`.
2. **Help/tutorial panel**: Help button toggled help panel visible.
3. **No console/page errors** observed.

Screenshots:
- `docs/screenshots/phase6-loaded.png`
- `docs/screenshots/phase6-help.png`

### Notes / caveats
- Save uses localStorage (with memory fallback) and versioned payload (v1). No IndexedDB/CrazyGames data adapter yet.
- Save restores map/networks/economy/clock/sim entities; it is a pragmatic full-state snapshot.
- First-run tutorial is minimal (help panel auto-shown once + tip toast), not a guided step-by-step mission.
- No sound/settings panel (no audio implemented).

## Phase 7 — Platform & performance (2026-12-14)

### Typecheck
Command:
```bash
npm run typecheck
```
Result: PASS.

### Unit tests
Command:
```bash
npm test
```
Result: PASS
- Test Files: 12 passed (12)
- Tests: 50 passed (50)
- New Phase 7 coverage:
  - `tests/platform.test.ts` (2) — CrazyGames adapter no-ops safely when SDK unavailable; Noop adapter safe.

### Production builds
Commands:
```bash
npm run build
BASE_PATH=/routebound/ npm run build
```
Result: PASS (both)
- Default build: `index-D8PJjqsF.js` 121.91 kB gzip 36.05 kB, `index-D2LC9rPZ.css` 13.10 kB, `three-uLVTqFl1.js` 496.40 kB gzip 126.04 kB.
- Base-path build confirmed `dist/index.html` references `/routebound/assets/...` (and relative favicon).

### Browser smoke (Playwright Chromium headless, production preview)
- Game loaded, new game started, speed 1x resumed: `paused=false`, no page/console errors. No CrazyGames SDK present; adapter no-op did not cause errors.

### Platform notes
- CrazyGames SDK v3 adapter implemented (`src/platform/crazygames/CrazyGamesAdapter.ts`) with async init and gameplayStart/Stop; safe no-op outside CrazyGames. Not verified in real CrazyGames environment.
- No CrazyGames Data module adapter implemented.
- GitHub Pages workflow present (`.github/workflows/deploy-pages.yml`) with BASE_PATH from repo name.
- Bundle: three.js is the dominant chunk (~496 kB minified / 126 kB gzip), app code ~122 kB / 36 kB gzip.

### Remaining caveats
- No real CrazyGames QA/preview verification.
- No CrazyGames Data cloud-save adapter.
- No explicit low/medium graphics settings toggle.
- External Google Fonts are referenced in `index.html` (fallback fonts apply if blocked).
