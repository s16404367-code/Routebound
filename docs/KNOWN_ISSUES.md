# Known Issues — ROUTEBOUND

## Current status (Phase 6 complete - progression/product polish MVP)
Phases 0-6 are implemented and verified by automated tests + browser smoke.
Works now: menu, seeded map, camera, road building (8 tiers), upgrade/demolish, one-way, signals with timing cycle, stop/yield/no-entry, speed limit override, lane-connector presets, bridges (shallow water) + tunnels (rock/steep), road graph A* pathfinding, cars/trucks moving on roads, trip generation/completion, building overload/storage pressure, maintenance cost, territory expansion, road-tier progression by deliveries, money rewards/costs, pause/1x/2x/3x. Multimodal mode adds starter Central Station + 2 harbours, rail track placement/removal/signals/switches (basic), trains on rail tracks, sea route editor (basic), ships following validated water waypoints, and train/ship income. Save/load includes local autosave, Continue, Export/Import, Reset+confirm, and corrupted-save handling.

## Known issues / limitations
- **Lane connectors UI is preset-based** (all/straight/no-left/no-right) rather than a full per-direction graphical editor; pathfinding respects connectors.
- **No dynamic rerouting** when a road is removed mid-trip; vehicles may get stuck/fail after timeout (no false reward paid).
- **Roundabouts not implemented** (junctions + signals/connectors cover core control).
- **Bridge/tunnel placement is automatic** based on terrain (no explicit bridge/tunnel draw mode); rules/visuals are simple.
- **Building overload** affects rewards and is shown in inspector, but there is no map overlay/heatmap visualization.
- **Pathfinding has no cache/invalidation** (small maps are fine for now).
- **No save/load/settings** yet (Phase 6). Continue disabled.
- **Rail (Phase 4 MVP)**: rail is tile-grid based (no spline curve editor). Switch preference is cycleable/stored but not fully enforced as hard turnout routing in path selection. Rail signals are simple timed red/green; block occupancy prevents overlap. No in-game station placement tool (starter station exists; freight stations supported in model/sim). Rail bridges/tunnels not implemented; road/rail crossing is possible. Intermodal transfer is basic (no full multi-leg passenger/cargo path chain).
- **Sea (Phase 5 MVP)**: two starter harbours are placed in Multimodal maps. Sea route editor is minimal (click harbour start/end, click water to add/move waypoint, click selected waypoint to delete, clear last route/waypoint tool). Route validation rejects land crossing. Ships follow waypoint polylines and generate delivery income. No ship collision simulation, no channel-dredging tool, and no full multi-leg port-road-rail transfer chain.
- **No Sculta GLB assets** yet; procedural primitives used for buildings/trees/vehicles (Sculta pipeline still to be used for a meaningful asset set).
- **Touch controls** are basic (no pinch-zoom). Desktop-first.
- **UI polish/tutorial** still limited; onboarding not complete.
- Dedicated red/green phase-blocking unit test still recommended (signal sim behavior is covered indirectly).
- npm audit reports transitive dev-dependency vulnerabilities (toolchain); not auto-fixed.

## Resolved
- Phase 0: fixed initial typecheck failure (`process.env` in `vite.config.ts`) by adding `@types/node`.
- Phase 1: fixed world-gen buildable/unlocked invariant; fixed SimClock float boundary + dt clamp.
- Phase 2: fixed lane-connector test expectation (directional turn rule + U-turn-at-dead-end case); verified clean delivery loop (money increases only from completed trips).
- Phase 3: fixed bridge-placement test (shallow water allowed as bridge when unlocked); fixed bridge/tunnel drag toast spam (single-tile only).

- **CrazyGames**: SDK adapter exists but was not verified in a real CrazyGames environment. No Data module adapter.
- **Performance**: no low/medium graphics quality toggle. Three.js bundle is the main chunk (~496 kB minified / 126 kB gzip).
- **Fonts**: Google Fonts linked in HTML (fallbacks exist; external resource).
