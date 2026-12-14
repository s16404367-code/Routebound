# ROUTEBOUND

ROUTEBOUND is an original browser-based transport construction and traffic-management simulator (2.5D isometric) built with **TypeScript + Vite + Three.js**.

You build and manage transport networks for a procedurally generated, growing settlement: roads, traffic controls, and (in Multimodal mode) railways and shipping routes. Successful trips and deliveries earn money; congestion and bad planning cost you.

> Status: active development. See `docs/ACCEPTANCE_LEDGER.md` and `docs/TEST_REPORT.md` for evidence-backed progress.

## Features (target scope)
- **Two modes:** Road Network, Multimodal Network (roads + rail + sea)
- **Three difficulties:** Easy / Medium / Hard (materially different settings)
- **Seeded procedural maps:** plains, hills/mountains, rivers/lakes/sea, islands, deterministic by seed
- **8 road tiers:** Gravel Track → Highway, with distinct cost/speed/capacity
- **Road tools:** draw/snap/connect, upgrade/demolish, one-way, lane connectors, signals, signs, turn restrictions, roundabouts, bridges, tunnels
- **Simulation:** cars/trucks, passenger/freight demand, pathfinding, queues/congestion, pause + 1x/2x/3x
- **Multimodal:** rail graph (tracks/switches/signals/stations/trains) + sea routes (ports/waypoints/ships), with transfers
- **Progression:** budget, rewards, unlocks, territory expansion, building growth
- **Persistence:** autosave, save/load, export/import, safe corrupted-save recovery
- **Platform:** static build for GitHub Pages; CrazyGames SDK v3 adapter (safe no-op outside CrazyGames)

## Tech stack
- TypeScript (strict)
- Vite
- Three.js (rendering)
- DOM/CSS UI overlay
- Vitest (unit tests)

No React, no backend server, no paid APIs.

## Local setup

### Prerequisites
- Node.js 20+ (LTS recommended)
- npm

### Install
```bash
npm install
```

### Run (dev)
```bash
npm run dev
```
Then open the printed local URL (default `http://localhost:5173`).

### Typecheck
```bash
npm run typecheck
```

### Test
```bash
npm test
```

### Production build
```bash
npm run build
```

### Preview production build
```bash
npm run preview
```
Then open `http://localhost:4173`.

## GitHub Pages deployment (static)

This repo includes a GitHub Actions workflow: `.github/workflows/deploy-pages.yml`.

### One-time GitHub setup
1. Push this project to a GitHub repository (default branch `main`).
2. In GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow manually from the Actions tab).

The workflow builds with `BASE_PATH=/<repo-name>/` so assets work under `https://<user>.github.io/<repo>/`.
Vite base path is configured in `vite.config.ts` via the `BASE_PATH` environment variable (no username/repo hard-coding).

### Local GitHub Pages-style build check
```bash
BASE_PATH=/routebound/ npm run build
npm run preview
```

## Project structure
```text
src/
  app/                 # app bootstrap, game state wiring, mode selection
  world/               # terrain/map/seed/buildings/territory (authoritative)
  render/              # Three.js rendering, camera, meshes, instancing
  network/road/        # road graph, lanes/connectors/signals/pathfinding
  network/rail/        # rail graph, switches/signals/stations
  network/sea/         # ports, sea routes/waypoints, validation
  simulation/          # fixed-step clock, vehicles, trips, spawning, movement
  economy/             # costs, rewards, upkeep, progression
  ui/                  # DOM HUD/panels/menus/tool controls
  persistence/         # save/load/autosave/export/import adapters
  platform/crazygames/ # CrazyGames SDK adapter (safe no-op outside CG)
  content/             # balancing/config/data
public/assets/         # exported runtime assets (GLB/textures)
assets/sculta/         # Sculta source scripts (.sculta)
tests/                 # Vitest unit tests
docs/                  # decisions, acceptance ledger, test report, issues
```

## Sculta assets
Procedural hard-surface assets are authored with Sculta (`.sculta` sources in `assets/sculta/`) and exported as `.glb` into `public/assets/`.
The Sculta engine/runtime is **not** bundled into the game. See `docs/TECHNICAL_DECISIONS.md` and `THIRD_PARTY_NOTICES.md`.

## CrazyGames notes
The CrazyGames SDK v3 integration is isolated behind `src/platform/crazygames/`. When not running on CrazyGames, the adapter no-ops safely. Real platform verification requires CrazyGames preview/submission environment (documented in `docs/KNOWN_ISSUES.md` / test report when implemented).

## License / notices
See `THIRD_PARTY_NOTICES.md`. This project is original and does not copy third-party game assets/code.
