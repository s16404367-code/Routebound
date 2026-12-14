# Third-Party Notices — ROUTEBOUND

This project is original. No proprietary game assets/code/UI/text were copied.

## Runtime dependencies
- **three** (MIT) — https://github.com/mrdoob/three.js — 3D rendering library.
- **Google Fonts (Baloo 2, Nunito)** (SIL Open Font License 1.1) — loaded via fonts.googleapis.com/fonts.gstatic.com in `index.html` for UI typography. The game remains functional without them (fallback fonts).

## Dev dependencies
- **vite** (MIT) — build/dev tooling.
- **typescript** (Apache-2.0) — type checking.
- **vitest** (MIT) — unit tests.
- **@types/three** (MIT) — TypeScript types.

## Tools / references (not bundled in runtime)
- **Sculta 3D** (GPL-3.0 project; CLI used as an authoring tool only) — https://sculta3d.com / https://github.com/wrong-nebula/sculta. Sculta engine/runtime is NOT bundled into the shipped game. Only generated/exported assets (GLB) and authored `.sculta` source scripts are included. See `assets/sculta/`.
- **CrazyGames SDK** — integrated via isolated adapter; SDK script loaded only in CrazyGames context per official docs. Not bundled as a static dependency in this repo.

## Assets
- Project-created procedural assets exported via Sculta and/or generated procedurally in Three.js. Source scripts stored in `assets/sculta/`.
- Favicon is project-authored SVG (`public/favicon.svg`).

## Reference materials (design inspiration only; no copying)
- Traffic Architect (Steam) — genre reference only. No assets/code/UI/text copied.
