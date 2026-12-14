# Acceptance Ledger — ROUTEBOUND

Living ledger (Unlazy-style manual discipline). Statuses: `not-started` | `in-progress` | `verified` | `blocked` | `partial`.
"Verified" means a check was actually run and the evidence is recorded in `docs/TEST_REPORT.md` or noted below.

## Baseline (Phase 0)
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| P0-1 | Inspect workspace/tools; record baseline | `/home/user/routebound`, `docs/TEST_REPORT.md` | `ls`, tool versions, no existing app | verified | Workspace contained only uploaded brief files; node v20.20.2, npm 10.8.2, python 3.13.18, sculta 0.4.6 available (npx). No existing game code. |
| P0-2 | Project scaffold (Vite+TS+Three) | `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html` | `npm install`, `npm run build` | verified | See Phase 1 build evidence in TEST_REPORT (scaffold builds). |
| P0-3 | AGENTS.md + workflow methods documented honestly | `AGENTS.md` | manual review | verified | References inspected (Unlazy/Ponytail/Graphify/Addy Osmani repos). No unavailable tools claimed as run. |
| P0-4 | Acceptance ledger / decisions / test report docs exist | `docs/` | file exists | verified | This file + TECHNICAL_DECISIONS.md + TEST_REPORT.md + KNOWN_ISSUES.md. |
| P0-5 | GitHub Pages workflow + configurable base path | `.github/workflows/deploy-pages.yml`, `vite.config.ts` | build with BASE_PATH | verified | `BASE_PATH=/routebound/ npm run build` passes; assets resolve under base. |

## Core platform / shell
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| CORE-1 | App launches from production build | `dist/`, `vite.config.ts` | `npm run build && npm run preview` | verified | Phase 1: production build served via vite preview; Playwright smoke loaded menu+game, no page/console errors. |
| CORE-2 | Main menu: New Game, Continue, mode select, difficulty, seed, settings | `src/ui/UIManager.ts` | manual smoke | partial | New Game, Continue, mode/difficulty/seed, Import/Reset save present. Settings panel minimal (help/shortcuts in-game; no sound settings since no sound). |
| CORE-3 | Deterministic seeded map generation (same seed => same map) | `src/world/generate.ts` | unit test | verified | `tests/world.test.ts` passes (same seed => identical tiles+buildings; different seeds differ). |
| CORE-4 | 2.5D isometric camera (pan/zoom/rotate/tilt as practical) | `src/render/WorldRenderer.ts` | manual smoke | verified | Drag pan, wheel zoom, Q/E + right-drag rotate, R reset verified in Playwright/manual smoke. |
| CORE-5 | Pause / 1x / 2x / 3x speed | `src/simulation/Clock.ts`, `src/ui/` | unit + manual | verified | `tests/clock.test.ts` (6 tests) + Playwright smoke (speed buttons + Space/1/2/3 shortcuts). |
| CORE-6 | Responsive layout (desktop-first, tablet/mobile practical) | `src/ui/styles.css` | manual resize | partial | Desktop (1400x800) and mobile (390x740) Playwright screenshots render without errors; touch polish still pending. |
| CORE-7 | No decorative controls; disabled controls explained | `src/ui/UIManager.ts` | manual audit | verified | Continue/Reset disabled when no save; mode-specific rail/sea tools hidden in Road mode; active tools wired. |

## World / terrain / buildings
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| WORLD-1 | Procedural terrain: plains, hills, mountains, rivers, lakes, sea, coastlines, islands | `src/world/generate.ts`, `src/render/WorldRenderer.ts` | unit + visual | verified | Seeded heightfield + falloff + water/rock/snow/sand classification. Visual smoke screenshots show land/water/elevation; unit tests confirm land+water present. |
| WORLD-2 | Water/land/elevation are gameplay data (not just paint) | `src/world/types.ts`, `src/world/generate.ts` | unit tests | verified | Tile stores elevation/waterDepth/terrain/buildable/unlocked/slope; tests validate water/land/buildability invariants. |
| WORLD-3 | Buildings spawn on valid plots with spacing/road-access awareness | `src/world/generate.ts` | unit + visual | verified | Buildings placed on unlocked land with spacing; access tile assigned. Tests confirm footprint tiles valid/unlocked and kinds present. |
| WORLD-4 | Initial map leaves solvable first connection challenge | `src/world/generate.ts` | manual + test | partial | Starter buildings placed in unlocked center with access points; road building (Phase 2) will make the challenge playable. |
| WORLD-5 | Territory unlocks expand playable map in stages | `src/world/` | manual | partial | Initial unlocked radius implemented (difficulty-scaled). Expansion/progression not yet implemented. |
| WORLD-6 | Building growth over time (houses/shops/industry clusters) | `src/world/growth.ts` | manual | not-started | |

## Road system (Mode A core)
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| ROAD-1 | 8 data-driven road tiers with distinct cost/speed/capacity/visual | `src/content/roadTiers.ts`, `src/ui/`, `src/render/` | unit + visual | verified | 8 tiers defined with distinct cost/speed/lanes/capacity; selectable in toolbar; rendered with different widths/colors. |
| ROAD-2 | Road placement/draw with snapping, curves/segments, junction creation | `src/network/road/RoadNetwork.ts`, `src/app/App.ts` | manual | verified | Grid-snapped tile placement (click/drag) with cost checks; junctions form naturally at 3+ connections. |
| ROAD-3 | Connect to buildings and existing endpoints | `src/network/road/RoadNetwork.ts` | unit + manual | verified | Building access connection detected; connected buildings generate trips in sim smoke. |
| ROAD-4 | Select/inspect/upgrade/demolish with cost/refund feedback | `src/app/App.ts`, `src/ui/` | manual | verified | Upgrade/demolish tools work; costs/refunds applied; inspector shows road info. |
| ROAD-5 | One-way direction + lane direction | `src/network/road/` | unit | verified | One-way cycles N/E/S/W/off; pathfinding respects direction (tests pass). |
| ROAD-6 | Lane connectors at junctions (left/straight/right) | `src/network/road/` | unit + manual | partial | Preset-based lane connector cycling (all/straight/no-left/no-right) implemented and pathfinding respects connectors (tests). Inspector/tooltip shows control. Full per-movement graphical editor deferred. |
| ROAD-7 | Traffic lights with phases/timing (preset/simple reliable) | `src/network/road/`, `src/simulation/TrafficSim.ts` | unit + manual | verified | 2-phase NS/EW signal with cycleable timing (6/9/12/15s) via tool; sim respects phases. Timing shown in inspector. |
| ROAD-8 | Stop/give-way/no-entry/speed/one-way signs affecting sim | `src/network/road/`, `src/simulation/TrafficSim.ts` | unit + manual | verified | Stop/yield/no-entry/one-way affect pathing/waiting; speed limit override tool cycles 20/40/60/80/default and sim respects it. |
| ROAD-9 | Turn restrictions / junction priority | `src/network/road/` | unit | partial | Lane-connector presets provide turn restrictions; one-way/no-entry restrict movement. Formal priority rules/roundabout priority minimal. |
| ROAD-10 | Roundabouts (if feasible) or documented omission | `src/network/road/` | manual | not-started | Not implemented (deferred). Junctions + signals/connectors provide core control. |
| ROAD-11 | Bridges over water / elevated crossings | `src/network/road/RoadNetwork.ts`, `src/render/WorldRenderer.ts` | manual | partial | Auto-bridge placement on shallow water (cost multiplier) + raised bridge rendering. Visual/smoke confirmed. Needs more edge-case polish. |
| ROAD-12 | Tunnels through suitable hills/mountains | `src/network/road/RoadNetwork.ts`, `src/render/WorldRenderer.ts` | manual | partial | Auto-tunnel placement on rock/steep terrain (cost multiplier) + portal rendering. Smoke confirmed. Needs more terrain-rule polish. |
| ROAD-13 | Road graph pathfinding (A*/Dijkstra), cached/invalidation | `src/network/road/pathfinding.ts` | unit | partial | A* pathfinding implemented and tested (one-way/connectors). Caching/invalidation not yet added (map small; acceptable for now). |
| ROAD-14 | Cars/trucks use road graph (no teleport) | `src/simulation/TrafficSim.ts`, `src/render/WorldRenderer.ts` | manual | verified | Vehicles follow path nodes tile-by-tile; rendered as moving meshes. Smoke test showed active vehicles and completions. |
| ROAD-15 | Lane/edge capacity, queues, congestion | `src/simulation/TrafficSim.ts`, `src/ui/` | unit + manual | partial | Per-tile capacity and waiting/stuck logic implemented; HUD shows congestion/fail count; inspector shows tile occupancy/capacity. Visual queue indicators still basic. |
| ROAD-16 | Signals respected (red stops, green allows valid movement) | `src/simulation/TrafficSim.ts` | unit | partial | Sim checks signal phase before entry; basic signal test passes. More explicit red/green unit test desirable. |
| ROAD-17 | Reroute or clear no-route state on blockage | `src/simulation/TrafficSim.ts` | unit | partial | No-route trips fail clearly and award no money; stuck vehicles fail after timeout. Dynamic reroute on mid-trip blockage not implemented yet. |

## Rail system (Multimodal)
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| RAIL-1 | Distinct rail graph/layer | `src/network/rail/RailNetwork.ts` | code + unit | verified | Separate RailNetwork graph with own tile map/pathfinding/sim; independent from road graph. |
| RAIL-2 | Track placement, straight/curved segments, connectors | `src/network/rail/`, `src/app/App.ts` | manual | partial | Track placement/removal tool works in Multimodal mode; adjacency connectors form automatically. Curved/geometry is tile-grid based (no spline editor). |
| RAIL-3 | Switches/turnouts + valid branch routing | `src/network/rail/RailNetwork.ts` | unit | partial | Junction switch preference can be cycled and stored; rail pathing uses connected graph. Switch preference not fully enforced in path selection/movement. |
| RAIL-4 | Signals/block occupancy preventing collisions | `src/simulation/TrainSim.ts` | unit | verified | Block occupancy reserves tiles and prevents overlap; rail signal alternates red/green. Test confirms no overlap. |
| RAIL-5 | Passenger/freight stations, road access | `src/world/generate.ts`, `src/world/types.ts` | manual | partial | Starter passenger station generated in Multimodal; freight station supported by model/sim. Road access points exist. No in-game station placement tool yet. |
| RAIL-6 | Trains follow tracks, stop/load/unload at stations | `src/simulation/TrainSim.ts` | manual+unit | verified | Trains spawn between connected stations, follow rail path nodes only, complete trips and earn money. Smoke showed completed train delivery. |
| RAIL-7 | Rail bridges/tunnels/crossings where required | `src/network/rail/RailNetwork.ts` | manual | partial | Road/rail crossings allowed (track can be placed on road tile). Rail bridges/tunnels not implemented. |
| RAIL-8 | Starter station prebuilt in Multimodal mode (functional) | `src/world/generate.ts` | manual | verified | Multimodal map generation places Central Station (passenger_station) and Harbour Port; station is connectable by rail and used by train sim. |
| RAIL-9 | Passenger/freight transfer has gameplay impact | `src/simulation/TrainSim.ts` | manual | partial | Rail station-to-station trips generate income; road access points support intermodal connection. Full multi-leg passenger/cargo transfer chain not yet simulated. |

## Maritime system (Multimodal)
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| SEA-1 | Distinct sea-route network | `src/network/sea/SeaNetwork.ts` | code + unit | verified | Separate SeaNetwork model (routes/waypoints/drafts) independent from road/rail. |
| SEA-2 | Ports/harbours with valid water access | `src/world/generate.ts` | manual | partial | Two starter harbours placed in Multimodal mode on coastal land near water. No in-game harbour placement tool yet. |
| SEA-3 | Waypoint route editor (place/move/delete) | `src/app/App.ts`, `src/network/sea/SeaNetwork.ts` | manual | partial | Sea Route tool supports start/end at harbour, add water waypoints, select/move waypoint, delete waypoint (click selected again) and clear route. UI is minimal but functional. |
| SEA-4 | Route validation: stays in navigable water, ends at valid port | `src/network/sea/SeaNetwork.ts` | unit | verified | Waypoint/segment validation rejects land/out-of-bounds and requires two different harbours. Unit test covers land rejection. |
| SEA-5 | Ships follow waypoints; cannot cross land | `src/simulation/ShipSim.ts` | unit + manual | verified | Ships spawn on valid routes and follow waypoint polyline; route validation prevents land-crossing segments. Smoke showed moving ship; unit test showed deliveries/income. |
| SEA-6 | Channels/buoys/markers (where useful) | `src/render/WorldRenderer.ts` | visual | partial | Route line and buoy markers rendered for routes and draft waypoints. No dedicated channel dredging mechanic. |
| SEA-7 | Route intersection/collision-avoidance rule | `src/network/sea/` | manual | partial | Simple model: one ship per route; no physical collision simulation. Routes may visually cross but ships are independent. |
| SEA-8 | Starter harbour prebuilt in Multimodal mode (functional) | `src/world/generate.ts` | manual | verified | Two starter harbours placed in Multimodal maps (same-water preference). Harbours usable by sea-route tool and ship sim. |
| SEA-9 | Port-to-road/rail transfer affects gameplay | `src/simulation/ShipSim.ts` | manual | partial | Ship deliveries generate income (gameplay impact). Harbours have road access points. Full cargo/passenger transfer chain with road/rail not simulated. |

## Economy / progression / demand
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| ECO-1 | Starting budget + one unlocked plot | `src/content/difficulty.ts`, `src/app/App.ts`, `src/world/generate.ts` | manual | verified | Starting budget applied per difficulty. Initial unlocked territory (radius) implemented; territory can be expanded via in-game action (cost). |
| ECO-2 | Residential generates passengers; commercial attracts; industry generates cargo | `src/simulation/TrafficSim.ts` | unit + manual | verified | Origin/destination selection uses building kinds (industrial->cargo, residential->passenger, commercial attracts). Smoke sim produced passenger/cargo trips. |
| ECO-3 | Rewards on successful arrival/delivery only; blocked/failed no fake reward | `src/simulation/TrafficSim.ts` | unit | verified | Completed trips add reward; no-route/failed trips do not. Tests pass. |
| ECO-4 | Construction costs, upgrades, unlock costs, maintenance where appropriate | `src/content/roadTiers.ts`, `src/app/App.ts` | manual | partial | Build/upgrade costs and demolish refunds applied. Periodic road maintenance cost (difficulty-scaled) and territory expansion cost applied. Rail/sea unlock costs pending. |
| ECO-5 | Building capacity/overload indicators | `src/simulation/TrafficSim.ts`, `src/ui/UIManager.ts` | manual | partial | Building storage/overload tracked; overloaded destination reduces reward; inspector shows storage/overload. Visual map indicators still minimal. |
| ECO-6 | Progression/unlocks (road tiers, rail/sea tools, territory, buildings) | `src/app/App.ts`, `src/world/generate.ts` | manual | partial | Road tier unlocks by completed deliveries; territory expansion action unlocks new area/buildings. Rail/sea progression pending. |
| ECO-7 | Player sees why income/congestion happens | `src/ui/` | manual | partial | HUD shows money/completed/failed/congestion; toasts show no-route/overload/reward feedback; inspector shows occupancy and overload. More detailed trip-failure reasons could be surfaced. |

## Modes / difficulty
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| MODE-1 | Road Network mode (roads/cars/trucks only) | `src/app/App.ts`, `src/ui/` | manual | partial | Mode selectable and persisted in game state; road tools/vehicles not yet implemented (Phase 2). |
| MODE-2 | Multimodal mode (road + rail + sea) | `src/app/App.ts` | manual | verified | Mode selectable; road+rail+sea systems present. Starter station and 2 harbours placed; rail tools and sea route tools available in Multimodal only. |
| MODE-3 | Multimodal starts with functional starter station + harbour | `src/world/generate.ts` | manual | not-started | Stub hook present; real functional station+harbour planned Phases 4-5. |
| MODE-4 | Easy/Medium/Hard in both modes, materially different | `src/content/difficulty.ts` | unit + manual | partial | Config values differ (money/territory/growth/costs). World gen uses difficulty (territory/slope). Smoke showed $2800/Medium vs $1800/Hard. Full sim effects come with later phases. |
| MODE-5 | Rail/sea tools not active in Road mode | `src/ui/`, `src/app/App.ts` | manual | verified | Rail/sea tools hidden in Road mode and blocked in app logic; visible in Multimodal. |

## Persistence / platform / release
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| SAVE-1 | Versioned save, autosave, safe corrupted-save recovery | `src/persistence/save.ts` | unit | verified | Versioned payload (v1), autosave, corrupted/invalid save reported safely. 4 tests pass. |
| SAVE-2 | New Game / Continue / Reset (confirm) / Export-Import | `src/ui/`, `src/persistence/`, `src/app/App.ts` | manual | verified | New/Continue/Reset(confirm)/Export/Import implemented. Playwright smoke confirmed save, reload, continue, restored money+roads. |
| SAVE-3 | Local storage adapter (IndexedDB/localStorage) | `src/persistence/storage.ts` | manual | partial | localStorage adapter with memory fallback implemented. IndexedDB adapter not added (localStorage sufficient for MVP; CrazyGames data adapter stub still pending). |
| PLAT-1 | CrazyGames SDK v3 adapter, safe no-op outside CG | `src/platform/crazygames/CrazyGamesAdapter.ts` | code review + unit | partial | Adapter implemented (init/gameplayStart/gameplayStop) and safe no-op tested. Real CrazyGames environment not verified. |
| PLAT-2 | gameplayStart/gameplayStop at correct transitions | `src/app/App.ts` | code review | partial | Wired on start/pause/resume/menu/load transitions. Real CG runtime behavior not verified. |
| PLAT-3 | Data module adapter respecting 1MB limit (no fake cloud sync) | `src/platform/crazygames/` | code review | not-started | Not implemented. LocalStorage save exists; no CrazyGames Data module adapter. |
| PLAT-4 | GitHub Pages base-path works (no absolute broken assets) | `vite.config.ts`, `.github/workflows/deploy-pages.yml` | build + preview | verified | `BASE_PATH=/routebound/ npm run build` succeeds; built index references `/routebound/assets/...`; workflow sets BASE_PATH from repo name. |
| REL-1 | README with exact run/test/build commands | `README.md` | manual | partial | README includes run/test/build/deploy notes; needs final handoff polish. |
| REL-2 | docs/TEST_REPORT.md with actual command outputs | `docs/TEST_REPORT.md` | manual | partial | Phases 0-6 recorded with actual command results; final handoff section pending. |
| REL-3 | docs/KNOWN_ISSUES.md honest | `docs/KNOWN_ISSUES.md` | manual | partial | Updated through Phase 6; final pass still needed. |
| REL-4 | THIRD_PARTY_NOTICES.md | `THIRD_PARTY_NOTICES.md` | manual | not-started | |
| REL-5 | Source ZIP (no node_modules/caches/secrets) | `/home/user/routebound-source.zip` | file inspect | not-started | |

## Required test coverage (from prompt)
| ID | Requirement | Location | Check | Status | Evidence |
|---|---|---|---|---|---|
| TEST-1 | Deterministic seeded map generation | `tests/world.test.ts` | vitest | verified | Passes. |
| TEST-2 | Land/water/buildability and bridge/tunnel validation | `tests/world.test.ts`, `tests/road.test.ts` | vitest | partial | Land/water/buildability covered. Bridge placement on shallow water validated in road tests. Tunnel/bridge terrain-edge cases still need more coverage. |
| TEST-3 | Road graph connection, direction, lane connectors, route finding | `tests/road.test.ts` | vitest | verified | 8 tests pass. |
| TEST-4 | Red/green signal behaviour, one-way, turn restrictions | `tests/road.test.ts`, `tests/signal.test.ts`, `tests/phase3.test.ts` | vitest | partial | One-way/turn restrictions covered; signal storage/sim covered; speed limit cycle covered. Dedicated explicit red/green phase-blocking test still to add. |
| TEST-5 | Cars/trucks reach valid destinations and complete trips | `tests/traffic.test.ts` | vitest | verified | Traffic sim test completes trips and earns money. |
| TEST-6 | Blocked/no-route trips do not award false rewards | `tests/traffic.test.ts` | vitest | verified | No-route/isolated cases produce no earnings. |
| TEST-7 | Road capacity/queues/congestion respond to traffic | `tests/traffic.test.ts`, `tests/phase3.test.ts` | vitest | partial | Congestion stats coherent; overload/building pressure path exercised. Explicit queue-length/throughput assertion still to strengthen. |
| TEST-8 | Rail routing and train movement follow tracks only | `tests/rail.test.ts` | vitest | verified | 2 tests cover rail path routing and train movement/completion on tracks only. |
| TEST-9 | Switches/signals prevent incompatible train movements | `tests/rail.test.ts` | vitest | partial | Test covers block-occupancy no-overlap and switch cycle at junction. Full switch-routing enforcement and explicit timed red-phase stop assertion could be stronger. |
| TEST-10 | Ships follow sea waypoints and cannot cross land | `tests/sea.test.ts` | vitest | verified | Route validation rejects land; ships follow route and deliver income. |
| TEST-11 | Port/station transfers affect deliveries/passenger trips | `tests/sea.test.ts`, `tests/rail.test.ts` | vitest | partial | Rail and sea deliveries produce income and are connected to stations/harbours. Full multi-leg transfer chain not tested. |
| TEST-12 | Difficulty changes configured values | `tests/world.test.ts` | vitest | partial | Territory radius difference verified. Full config-value assertions to expand in later phases. |
| TEST-13 | 1x/2x/3x and pause affect simulation time correctly | `tests/clock.test.ts` | vitest | verified | Passes (6 tests). |
| TEST-14 | Save/load round-trip and corrupted-save recovery | `tests/` | vitest | not-started | |
| TEST-15 | UI controls invoke relevant system | `tests/` | vitest | not-started | |
