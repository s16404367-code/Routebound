# AGENTS.md — ROUTEBOUND

This file gives project-level instructions for AI coding agents working on ROUTEBOUND.
It summarises the workflow principles requested by the project brief and records how they were applied in this environment.

## Project snapshot
- **Name:** ROUTEBOUND
- **Type:** Browser-based transport construction and traffic-management simulator (2.5D / isometric)
- **Stack:** TypeScript + Vite + Three.js + DOM UI (no React, no backend runtime)
- **Targets:** Local dev, GitHub Pages static hosting, CrazyGames submission readiness (adapter-based)
- **Workspace root:** `/home/user/routebound` (this session)

## Non-negotiable rules
- Do not claim a feature works unless it was run and verified. Record evidence in `docs/TEST_REPORT.md` and `docs/ACCEPTANCE_LEDGER.md`.
- Do not create decorative/non-functional controls. Every visible control must work, be clearly disabled with a reason, or be removed.
- Do not copy code/art/UI/branding/maps/text from `Traffic Architect` or any other proprietary game. ROUTEBOUND is original.
- Do not add paid services, accounts, secrets, or global/system-wide installs.
- Do not push/deploy to the user's GitHub account without explicit permission. Prepare config and instructions only.
- Keep simulation state separate from rendering. Three.js meshes are views; authoritative state lives in world/network/simulation data.
- Keep balancing values in `src/content/` config/data files, not scattered magic numbers.
- Prefer small, verifiable vertical slices. Keep the game runnable after each phase.

## Workflow methods (applied)

### 1) Unlazy (Leonxlnx/unlazy) — completion discipline
Upstream inspected: https://github.com/Leonxlnx/unlazy (README + SKILL/method references reviewed on 2026-12-14).
**Applied in this project (manual adaptation, no Unlazy CLI/hooks installed):**
- Maintain a live acceptance ledger (`docs/ACCEPTANCE_LEDGER.md`) with requirement, location, check, status, evidence.
- Break work into phases and independently verifiable leaves (task tree below / in ledger).
- Define an observable check for each leaf (test, build, manual runtime check).
- Re-run relevant checks after final changes; report only evidence-backed status.
- Do not mark "done" from code presence alone.

**Not claimed:** the Unlazy `gate-check.mjs` tool/hook was not installed or executed in this environment; the discipline was applied manually.

### 2) Ponytail (DietrichGebert/ponytail) — YAGNI / minimal correct change
Upstream inspected: https://github.com/DietrichGebert/ponytail (README + skill).
**Applied:**
- Before adding a system, ask: does it need to exist for the requested gameplay/acceptance?
- Reuse existing project code/patterns before adding abstractions.
- Prefer standard browser/Three.js/Vite features; no React/physics/ECS/state libs by default.
- Keep diffs small and readable; delete dead code.
- **Never cut:** validation, save/data-loss protection, security/error handling, accessibility, or required gameplay depth.

### 3) Graphify (Graphify-Labs/graphify) — dependency/impact map
Upstream inspected: https://github.com/Graphify-Labs/graphify (README/skill).
**Applied (manual adaptation):** maintain a lightweight module dependency map in `docs/TECHNICAL_DECISIONS.md` (and update when structure changes); before editing shared systems, trace affected modules; after changes, run the relevant tests/build.
**Not claimed:** Graphify CLI/graph build was not installed/executed (not verified compatible/needed in this sandbox). Manual dependency tracing is used instead.

### 4) Addy Osmani Agent Skills — engineering lifecycle
Upstream inspected: https://github.com/addyosmani/agent-skills (README + using-agent-skills/getting-started).
**Applied skills (manual):** spec/idea refinement (from provided brief), planning/task breakdown, incremental implementation, TDD for core sim rules, debugging/recovery, browser/manual smoke testing, code review/self-review, performance awareness, documentation/ADR-style decisions, shipping/release prep.
**Not claimed:** the `skills` CLI was not used to install these packs; the relevant workflows were followed directly.

## Task tree (Phase plan)
- [x] Phase 0 — Audit & baseline: inspect workspace/tools, scaffold, AGENTS/ledger/decisions, baseline notes.
- [x] Phase 1 — Playable world foundation: Vite+TS+Three shell, seeded terrain/water/elevation, buildings, camera, selection, main menu, map generation.
- [ ] Phase 2 — Road gameplay slice (vertical): 8 road types, draw/snap/connect, road graph + A*/Dijkstra, cars/trucks, trips, basic junctions/signals, budget/rewards, pause/1x/2x/3x.
- [x] Phase 3 — Road management depth: lane connector presets, one-way/stop/yield/no-entry/speed limit, signal timing cycle (6/9/12/15s), bridges/tunnels, upgrades/demolish, occupancy/congestion info, maintenance cost, building capacity/overload pressure, territory expansion, difficulty balancing. (Roundabout/full graphical connector editor deferred.)
- [x] Phase 4 — Railway (Multimodal, MVP): rail graph, track placement/removal, basic switches/signals/block occupancy, starter station+harbour in Multimodal, trains follow tracks and complete station-to-station trips. Partial: switch enforcement, in-game station placement, rail bridges/tunnels, full transfer chain.
- [x] Phase 5 — Maritime (Multimodal, MVP): starter harbours, sea route editor (basic), waypoint/segment water validation, route/buoy rendering, ships follow waypoints and deliver income. Partial: no collision sim, no channel dredging, no full multi-leg transfer chain.
- [x] Phase 6 — Progression & product polish (MVP): both modes + 3 difficulties playable, territory expansion/unlocks, help/tutorial panel, save/load/autosave/export/import/reset-confirm/corrupted-save handling (localStorage). Partial: richer onboarding, settings/sound, deeper progression, mobile polish.
- [x] Phase 7 — Platform & performance (MVP): CrazyGames SDK v3 adapter (safe no-op, gameplayStart/Stop wired) + tests, GitHub Pages base-path build/workflow verified, bundle/asset audit. Partial: real CG env verification, CG Data adapter, low-end quality toggle, full a11y audit.
- [ ] Phase 8 — Final QA & handoff: full test run, production preview smoke, defect fixes, evidence, ZIP.

## Test commands (canonical)
Run from `/home/user/routebound`:
```bash
npm install
npm run typecheck
npm test
npm run build
npm run preview   # serves dist on http://localhost:4173 (honours BASE_PATH)
npm run dev       # dev server on http://localhost:5173
```

## Architecture boundaries (keep these separated)
- `src/world/` — terrain, buildability, map/seed, buildings, territory (authoritative world data).
- `src/network/road|rail|sea/` — typed graphs, pathfinding, validation, connectors/switches/signals/routes.
- `src/simulation/` — fixed-step clock, vehicle/trip movement, spawning, queues, transfers.
- `src/economy/` — costs, rewards, upkeep, progression/unlocks (data-driven).
- `src/render/` — Three.js scenes/meshes/camera/instancing; reads state, does not own it.
- `src/ui/` — DOM HUD/panels/menus/tool state; emits intents, no sim logic.
- `src/persistence/` — versioned save/load/autosave/import/export/local adapter.
- `src/platform/crazygames/` — isolated CrazyGames SDK adapter (no-op outside CrazyGames).
- `src/content/` — balancing/config/constants (road tiers, difficulty, economy, colours).

## Naming / style
- TypeScript strict; explicit types at module boundaries.
- Prefer pure functions for rules/pathfinding/validation (easy to unit test).
- Deterministic RNG only (seeded); never use `Math.random()` for simulation/world gen.
- No magic numbers in sim logic; read from config.
- Small modules; no speculative frameworks.

## Manual smoke checklist (every milestone)
- App loads (dev + preview build) with no console errors.
- Can start a new game (Road mode, Easy) and place a road.
- Vehicles move on roads and respect pause/speed.
- Money/rewards update on completed deliveries.
- Save/load round trip works (local).
