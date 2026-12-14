# Sculta asset sources

This folder contains editable Sculta (`.sculta`) source scripts for ROUTEBOUND's procedural hard-surface assets.
Generated runtime GLBs are exported to `public/assets/models/`.

## Tool
- Sculta 3D (WASM CLI) — https://sculta3d.com / https://github.com/wrong-nebula/sculta
- Verified locally in this workspace: `npx -y sculta-3d --version/help` reports `sculta 0.4.6 (WASM)`.

## Notes
- Sculta coordinate system is **Z-up** (meters by default). Three.js is Y-up; the loader/scene setup must account for this (rotate on import or bake orientation).
- Sculta engine/runtime is **not** bundled into the game. Only exported GLB assets are shipped.
- License: Sculta is GPL-3.0 (see upstream). Review license terms before redistributing Sculta code/tools. Generated asset provenance is documented in `../../docs/THIRD_PARTY_NOTICES.md`.

## Example export
```bash
npx -y sculta-3d eval --scene --out ../../public/assets/models/example.glb example.sculta
npx -y sculta-3d inspect ../../public/assets/models/example.glb
```
