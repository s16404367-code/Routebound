# Technical Decisions — ROUTEBOUND

Living record of material architecture decisions. Updated as the implementation evolves.

## 2026-12-14 — Phase 0 (audit/baseline)

### Environment / baseline
- Workspace inspected: `/home/user` contained only `/home/user/uploads/` with the 5 brief files. No existing game/project code.
- Tools available: Node v20.20.2, npm 10.8.2, Python 3.13.18, git present. `npx` available.
- Sculta available via `npx -y sculta-3d` (reported `sculta 0.4.6 (WASM)`). CLI help confirmed locally.
- Browser automation/runtime: Playwright is present under `/opt/playwright` in this sandbox (not used in Phase 0). Will use for smoke checks if compatible.
- Google Drive connector is enabled; the user-supplied test folder (`1mzoMZCNTv88NTKxmkrvyKh2YL9IW3pmA`) was inspected and contains a `CRAZYGAMES_KNOWLEDGE_LIBRARY` (reference material). No test files were required for Phase 0.

### Workflow skill inspection (evidence of inspection)
Inspected upstream docs/READMEs on 2026-12-14 (web fetch/search):
- Unlazy: https://github.com/Leonxlnx/unlazy (README, SKILL, references/method.md, orchestration) — adopted the acceptance-ledger + decomposition + verify-before-claim discipline manually. **Did not install/run `gate-check.mjs` or hooks.**
- Ponytail: https://github.com/DietrichGebert/ponytail (README, skill) — adopted YAGNI/minimal-solution ladder; explicitly kept validation/save-safety/accessibility.
- Graphify: https://github.com/Graphify-Labs/graphify (README, skill) — manual dependency/impact mapping used; **Graphify CLI not installed/executed**.
- Addy Osmani agent-skills: https://github.com/addyosmani/agent-skills (README, getting-started, using-agent-skills) — followed relevant lifecycle practices (spec/plan/incremental/TDD/debug/review/perf/docs/shipping) manually. **No `npx skills add` performed.**

### Stack (chosen)
- **TypeScript + Vite + Three.js** (per brief; no stronger reason to diverge).
- **Vitest** for unit tests (small, Vite-native, project-local). No React/testing-library since UI is DOM/vanilla.
- **No React, no physics engine, no ECS framework, no state-management framework, no map service.**
- DOM overlay for HUD/menus/panels (accessible, easy to style, no canvas text rendering complexity).

### Architecture (planned)
- **Authoritative state is plain data** (`GameState`) owned by simulation/world modules. Render layer reads state and syncs meshes; it never owns gameplay truth.
- **Separate graphs**: `RoadGraph`, `RailGraph`, `SeaGraph`. No shared geometry-as-truth. Multimodal transfers happen via explicit transfer links at stations/ports.
- **Pathfinding**: A* (Dijkstra fallback when heuristic not helpful) on road/rail graphs with edge costs based on travel time + congestion penalty. Routes cached per trip and invalidated on network/topology/signal-restriction changes or blockage.
- **Simulation**: fixed-step accumulator (e.g. 1/30s) decoupled from render (`requestAnimationFrame`). `pause` halts sim; `1x/2x/3x` scales sim time. Cap max steps per frame to avoid spiral of death.
- **Determinism**: seeded RNG (mulberry32/xoroshiro-style small PRNG) used for all world gen and spawn decisions; seed stored in save. No `Math.random()` in sim/world.

### Rendering / assets
- 2.5D isometric look using an `OrthographicCamera` (or perspective with fixed tilt) positioned for readable tilt. Default: orthographic camera with a slight rotation for classic tycoon readability.
- Instanced meshes for repeated props (trees, cars, buildings variants where possible).
- Low/Medium graphics setting (shadows/props density) planned.
- **Sculta**: use for hard-surface procedural assets; keep `.sculta` sources in `assets/sculta/` and export GLBs to `public/assets/`. Verify CLI syntax against installed version before batch use. Do not bundle Sculta runtime in game. Sculta is GPL-3.0 (per official download/docs context noted in brief) — we only redistribute generated assets and keep source scripts; no Sculta engine code bundled.
- **Three.js procedural geometry** for simple/repeating/organic forms (terrain tiles, water plane, trees, simple markers) where more efficient.

### GitHub Pages / base path
- Vite `base` reads `process.env.BASE_PATH || '/'`. GitHub Actions workflow sets `BASE_PATH=/${{ github.event.repository.name }}/`.
- All asset references use relative/Vite-resolved URLs (no hard-coded absolute domain paths).
- Hash-free SPA not required (single-page app, no client router). 

### CrazyGames
- Will integrate SDK v3 behind `src/platform/crazygames/` adapter. Real SDK calls only when `window.CrazyGames`/SDK environment is detected; otherwise safe no-op.
- Gameplay start/stop mapped to actual gameplay transitions.
- Data module used only when available and within 1MB limit; local IndexedDB/localStorage used for local testing. No fake cloud sync.
- SDK is not testable in this sandbox against real CrazyGames preview; will be marked implemented-but-not-platform-verified with manual test steps in docs.

### Save format
- Versioned JSON payload (`version`, `seed`, `mode`, `difficulty`, `world`, `networks`, `sim`, `economy`, `progression`, `settings`, `timestamp`).
- Stored locally via localStorage (small saves) with fallback/adapter; export/import as JSON file. Corrupted/unknown version handled safely (no overwrite of valid autosave).

## Dependency / module impact map (manual Graphify substitute)
- `src/content/*` -> used by world/sim/economy/ui (pure data). Safe to tune without logic changes.
- `src/world/*` -> feeds render + sim + network buildability. Changes require rerunning world tests + visual smoke.
- `src/network/road/*` -> used by sim movement, UI tools, economy costs. Changes require road graph/path tests.
- `src/network/rail/*`, `src/network/sea/*` -> used by sim + UI in Multimodal only.
- `src/simulation/*` -> depends on world+networks+economy; drives render state. Changes require sim/time/trip tests.
- `src/render/*` -> reads state only; should not affect sim outcomes.
- `src/ui/*` -> emits intents to app/sim; must not contain authoritative sim rules.
- `src/persistence/*` -> serializes/deserializes state; changes require save round-trip tests.
- `src/platform/crazygames/*` -> isolated; must not break non-CrazyGames boot.

Update this map when module boundaries change.

## 2026-12-14 — Phase 1 (playable world foundation)

### World model
- Grid-based tile map (96x96, tileSize=2 world units) with per-tile elevation, terrain kind, waterDepth, slope, buildable (intrinsic terrain suitability), unlocked (territory gate), buildingId/roadId refs.
- Terrain generated from seeded FBM value noise + radial island falloff + ridged-noise river/lake carving. Deterministic via `normalizeSeed` + mulberry32 PRNG + seeded permutation noise.
- Difficulty affects starting territory radius, buildable slope tolerance, budget, and other config values (config-driven).
- Buildings spawned in clusters on valid unlocked land with spacing and an access tile. Starter fallback flattening ensures a playable center.

### Rendering
- Three.js `PerspectiveCamera` with tilted orbit (yaw/pitch/distance) over a target point; drag pan, wheel zoom, Q/E/right-drag rotate, R reset.
- Terrain rendered as a single displaced `PlaneGeometry` with vertex colors by terrain type and locked-territory darkening. Water is a translucent plane at `map.waterLevel`.
- Buildings are simple procedural Three.js primitives (box + prism roof / chimney) colored by kind. Trees are lightweight cone+cylinder meshes placed deterministically on forest/grass tiles (capped).
- Picking uses raycast against terrain mesh.

### Sim clock
- Fixed-step accumulator (`SimClock`, default 1/30s step, capped steps/frame) with pause and 1x/2x/3x speed. Epsilon guard on step boundary for float stability.

### UI
- DOM overlay (menu + HUD + inspector + toast). No decorative controls: Continue disabled with reason when no save; no unimplemented tool buttons shown.
- Vite preview `allowedHosts: true` set for sandboxed preview host compatibility.

### Known follow-ups (Phase 2+)
- Replace/augment building primitives with Sculta-exported GLBs (keep `.sculta` sources).
- Add road graph, vehicles, trips, economy tick, and actual gameplay loop.
- Add save/load, settings, onboarding, territory expansion, building growth.
