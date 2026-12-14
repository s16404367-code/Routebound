import * as THREE from 'three';
import type { WorldMap, Tile, Building } from '../world/types';
import { getTile, tileIndex } from '../world/generate';
import type { RoadNetwork } from '../network/road/RoadNetwork';
import type { Vehicle } from '../simulation/TrafficSim';
import { getRoadTier } from '../content/roadTiers';
import type { RailNetwork } from '../network/rail/RailNetwork';
import type { Train } from '../simulation/TrainSim';
import type { SeaNetwork } from '../network/sea/SeaNetwork';
import type { Ship } from '../simulation/ShipSim';

export interface RenderCallbacks {
  onTileHover?: (tile: Tile | null) => void;
  onTileClick?: (tile: Tile | null, building: Building | null) => void;
  onTileDrag?: (tile: Tile | null) => void;
}

interface CameraState {
  target: THREE.Vector3;
  distance: number;
  yaw: number;   // radians around Y
  pitch: number;  // radians from horizontal
  minDistance: number;
  maxDistance: number;
}

const TERRAIN_COLORS: Record<string, number> = {
  deep_water: 0x2f7ea6,
  shallow_water: 0x4fa7c7,
  sand: 0xe7d6a8,
  grass: 0x86c47a,
  forest: 0x5ea86a,
  rock: 0x9a9490,
  snow: 0xf2f4f6,
};

const BUILDING_COLORS: Record<string, { base: number; roof: number }> = {
  residential: { base: 0xf2d9a6, roof: 0xd9866a },
  commercial:  { base: 0xf0efe8, roof: 0x5aa7c8 },
  industrial:  { base: 0xd6cdbd, roof: 0x8a7f73 },
  passenger_station: { base: 0xdce8f4, roof: 0x4a86c8 },
  freight_station: { base: 0xd8d2c8, roof: 0x8a6a4a },
  harbor: { base: 0xe8e2d4, roof: 0x3e8fa8 },
};

export class WorldRenderer {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private terrainMesh: THREE.Mesh | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private gridLines: THREE.LineSegments | null = null;
  private buildingGroup: THREE.Group = new THREE.Group();
  private decorGroup: THREE.Group = new THREE.Group();
  private roadGroup: THREE.Group = new THREE.Group();
  private vehicleGroup: THREE.Group = new THREE.Group();
  private railGroup: THREE.Group = new THREE.Group();
  private trainGroup: THREE.Group = new THREE.Group();
  private seaGroup: THREE.Group = new THREE.Group();
  private shipGroup: THREE.Group = new THREE.Group();
  private hoverMarker: THREE.Mesh;
  private selectMarker: THREE.Mesh;

  private map: WorldMap | null = null;
  private roadNetwork: RoadNetwork | null = null;
  private vehicleMeshes: Map<string, THREE.Object3D> = new Map();
  private railNetwork: RailNetwork | null = null;
  private trainMeshes: Map<string, THREE.Object3D> = new Map();
  private seaNetwork: SeaNetwork | null = null;
  private shipMeshes: Map<string, THREE.Object3D> = new Map();
  private callbacks: RenderCallbacks = {};

  private cam: CameraState = {
    target: new THREE.Vector3(0, 0, 0),
    distance: 90,
    yaw: Math.PI * 0.25,
    pitch: Math.PI * 0.28,
    minDistance: 25,
    maxDistance: 220,
  };

  // input state
  private dragging = false;
  private dragButton = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private hoveredTile: Tile | null = null;
  private selectedTile: Tile | null = null;
  private disposed = false;
  private dragPaintEnabled = false;
  private lastPaintKey: string | null = null;
  private lastDragTile: { x: number; y: number } | null = null;
  private quality: 'low' | 'medium' | 'high' = 'medium';

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcfeef2);
    this.scene.fog = new THREE.Fog(0xcfeef2, 180, 520);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);
    this.updateCameraPosition();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.tabIndex = 0;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildSkyDome();

    this.hoverMarker = this.createMarker(0x4ed6a5, 0.35);
    this.hoverMarker.visible = false;
    this.scene.add(this.hoverMarker);

    this.selectMarker = this.createMarker(0xf0c45a, 0.55);
    this.selectMarker.visible = false;
    this.scene.add(this.selectMarker);

    this.scene.add(this.buildingGroup);
    this.scene.add(this.decorGroup);
    this.scene.add(this.roadGroup);
    this.scene.add(this.vehicleGroup);
    this.scene.add(this.railGroup);
    this.scene.add(this.trainGroup);
    this.scene.add(this.seaGroup);
    this.scene.add(this.shipGroup);

    this.bindEvents();
  }

  setCallbacks(cb: RenderCallbacks): void {
    this.callbacks = cb;
  }

  setDragPaintEnabled(enabled: boolean): void {
    this.dragPaintEnabled = enabled;
    if (!enabled) this.lastDragTile = null;
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.quality = q;
    const dpr = q === 'low' ? 1 : q === 'medium' ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    if (this.scene.fog) {
      this.scene.fog = q === 'low' ? null : new THREE.Fog(0xcfeef2, q === 'high' ? 180 : 150, q === 'high' ? 520 : 420);
    }
  }

  getQuality(): 'low' | 'medium' | 'high' { return this.quality; }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setMap(map: WorldMap): void {
    this.map = map;
    this.clearMapObjects();
    this.buildTerrain(map);
    this.buildWater(map);
    this.buildGridLines(map);
    this.buildBuildings(map);
    this.buildDecor(map);

    // Center camera on map
    const cx = (map.width * map.tileSize) / 2;
    const cz = (map.height * map.tileSize) / 2;
    this.cam.target.set(cx, 0, cz);
    this.cam.distance = Math.max(60, Math.min(120, map.width * 0.9));
    this.updateCameraPosition();
  }

  rebuildMapVisualsKeepCamera(): void {
    if (!this.map) return;
    const saved = { ...this.cam };
    this.clearMapObjects();
    this.buildTerrain(this.map);
    this.buildWater(this.map);
    this.buildGridLines(this.map);
    this.buildBuildings(this.map);
    this.buildDecor(this.map);
    this.cam.target.copy(saved.target);
    this.cam.yaw = saved.yaw;
    this.cam.pitch = saved.pitch;
    this.cam.distance = saved.distance;
    this.updateCameraPosition();
  }

  render(): void {
    if (this.disposed) return;
    this.updateCameraPosition();
    this.renderer.render(this.scene, this.camera);
  }

  resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  resetCamera(): void {
    if (!this.map) return;
    const cx = (this.map.width * this.map.tileSize) / 2;
    const cz = (this.map.height * this.map.tileSize) / 2;
    this.cam.target.set(cx, 0, cz);
    this.cam.yaw = Math.PI * 0.25;
    this.cam.pitch = Math.PI * 0.28;
    this.cam.distance = Math.max(60, Math.min(120, this.map.width * 0.9));
    this.updateCameraPosition();
  }

  getSelectedTile(): Tile | null {
    return this.selectedTile;
  }

  dispose(): void {
    this.disposed = true;
    this.unbindEvents();
    this.renderer.dispose();
  }

  // ── Scene setup ──

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 0.75);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xfff2d6, 1.1);
    sun.position.set(120, 180, 80);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xc9e8ff, 0.35);
    fill.position.set(-100, 80, -60);
    this.scene.add(fill);
  }

  private buildSkyDome(): void {
    // Subtle gradient dome via a big sphere with vertex colors
    const geom = new THREE.SphereGeometry(450, 16, 12);
    const colors: number[] = [];
    const pos = geom.getAttribute('position');
    const top = new THREE.Color(0xa9dff2);
    const horizon = new THREE.Color(0xeaf8f6);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, (y + 100) / 450));
      c.copy(horizon).lerp(top, t);
      colors.push(c.r, c.g, c.b);
    }
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false });
    const dome = new THREE.Mesh(geom, mat);
    this.scene.add(dome);
  }

  private createMarker(color: number, opacity: number): THREE.Mesh {
    const geom = new THREE.PlaneGeometry(1, 1);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    return new THREE.Mesh(geom, mat);
  }

  // ── Map building ──

  private clearMapObjects(): void {
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      (this.terrainMesh.material as THREE.Material).dispose();
      this.terrainMesh = null;
    }
    if (this.waterMesh) {
      const shore = (this.waterMesh as any).userData?.shore as THREE.Mesh | undefined;
      if (shore) { this.scene.remove(shore); shore.geometry.dispose(); (shore.material as THREE.Material).dispose(); }
      this.scene.remove(this.waterMesh);
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.waterMesh = null;
    }
    if (this.gridLines) {
      this.scene.remove(this.gridLines);
      this.gridLines.geometry.dispose();
      (this.gridLines.material as THREE.Material).dispose();
      this.gridLines = null;
    }
    this.clearGroup(this.buildingGroup);
    this.clearGroup(this.decorGroup);
    this.clearGroup(this.roadGroup);
    this.clearGroup(this.vehicleGroup);
    this.vehicleMeshes.clear();
    this.clearGroup(this.railGroup);
    this.clearGroup(this.trainGroup);
    this.trainMeshes.clear();
    this.clearGroup(this.seaGroup);
    this.clearGroup(this.shipGroup);
    this.shipMeshes.clear();
    this.hoveredTile = null;
    this.selectedTile = null;
    this.hoverMarker.visible = false;
    this.selectMarker.visible = false;
  }

  private clearGroup(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) (mat as THREE.Material).dispose();
    }
  }

  private buildTerrain(map: WorldMap): void {
    const { width, height, tileSize } = map;
    const geom = new THREE.PlaneGeometry(width * tileSize, height * tileSize, width, height);
    geom.rotateX(-Math.PI / 2);
    // PlaneGeometry is centered at origin; shift so (0,0) tile is at origin corner
    geom.translate((width * tileSize) / 2, 0, (height * tileSize) / 2);

    const pos = geom.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    // PlaneGeometry vertices are laid out row by row: (width+1) vertices per row, (height+1) rows
    for (let row = 0; row <= height; row++) {
      for (let col = 0; col <= width; col++) {
        const vi = row * (width + 1) + col;
        // Map vertex to tile (clamp at edges)
        const tx = Math.min(col, width - 1);
        const ty = Math.min(row, height - 1);
        const tile = map.tiles[tileIndex(width, tx, ty)];

        // Elevation: use tile elevation, but flatten water for the terrain base a bit
        let y = tile.elevation;
        if (tile.waterDepth > 0) {
          y = tile.elevation - tile.waterDepth * 0.15; // slight underwater slope
        }
        pos.setY(vi, y);

        // Color
        const baseHex = TERRAIN_COLORS[tile.terrain] ?? 0x86c47a;
        color.setHex(baseHex);

        // Subtle variation by elevation
        const elevNorm = tile.elevation / 10;
        color.offsetHSL(0, 0, (elevNorm - 0.4) * 0.05);

        // Darken locked territory (clearly locked)
        if (!tile.unlocked) {
          color.lerp(new THREE.Color(0x5a6a68), 0.62);
          color.multiplyScalar(0.72);
        }

        // Slightly lighten sand near water
        if (tile.terrain === 'sand') {
          color.offsetHSL(0, -0.05, 0.03);
        }

        colors[vi * 3] = color.r;
        colors[vi * 3 + 1] = color.g;
        colors[vi * 3 + 2] = color.b;
      }
    }

    pos.needsUpdate = true;
    geom.computeVertexNormals();
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: false,
    });
    this.terrainMesh = new THREE.Mesh(geom, mat);
    this.terrainMesh.receiveShadow = false;
    this.terrainMesh.name = 'terrain';
    this.scene.add(this.terrainMesh);
  }

  private buildWater(map: WorldMap): void {
    const { width, height, tileSize } = map;
    const waterY = map.waterLevel;
    const geom = new THREE.PlaneGeometry(width * tileSize * 1.2, height * tileSize * 1.2);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3fa3c2,
      transparent: true,
      opacity: 0.62,
      roughness: 0.18,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    this.waterMesh = new THREE.Mesh(geom, mat);
    this.waterMesh.position.set((width * tileSize) / 2, waterY, (height * tileSize) / 2);
    this.waterMesh.name = 'water';
    this.scene.add(this.waterMesh);

    // Soft shore tint plane just above water to make lakes feel cohesive
    const shoreGeom = new THREE.PlaneGeometry(width * tileSize * 1.2, height * tileSize * 1.2);
    shoreGeom.rotateX(-Math.PI / 2);
    const shoreMat = new THREE.MeshBasicMaterial({ color: 0x8fd7ea, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false });
    const shore = new THREE.Mesh(shoreGeom, shoreMat);
    shore.position.set((width * tileSize) / 2, waterY + 0.02, (height * tileSize) / 2);
    shore.name = 'water-shore';
    this.scene.add(shore);
    // store as part of water mesh lifecycle by attaching
    (this.waterMesh as any).userData.shore = shore;
  }

  private buildGridLines(map: WorldMap): void {
    // Draw faint boundary around unlocked area as a visual hint
    const { width, height, tileSize } = map;
    const points: number[] = [];
    const y = 0.08;
    // Outer border
    const w = width * tileSize;
    const h = height * tileSize;
    points.push(0, y, 0, w, y, 0);
    points.push(w, y, 0, w, y, h);
    points.push(w, y, h, 0, y, h);
    points.push(0, y, h, 0, y, 0);

    // Unlocked territory boundary ring
    const cx = (width * tileSize) / 2;
    const cz = (height * tileSize) / 2;
    const r = map.unlockedRadius * tileSize;
    const segs = 96;
    for (let i = 0; i < segs; i++) {
      const a1 = (i / segs) * Math.PI * 2;
      const a2 = ((i + 1) / segs) * Math.PI * 2;
      points.push(cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r);
      points.push(cx + Math.cos(a2) * r, y, cz + Math.sin(a2) * r);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xf2d27a, transparent: true, opacity: 0.55 });
    this.gridLines = new THREE.LineSegments(geom, mat);
    this.scene.add(this.gridLines);
  }

  private buildBuildings(map: WorldMap): void {
    for (const b of map.buildings) {
      const group = this.createBuildingMesh(b, map);
      this.buildingGroup.add(group);
    }
  }

  private createBuildingMesh(b: Building, map: WorldMap): THREE.Group {
    const { tileSize } = map;
    const group = new THREE.Group();
    group.name = `building:${b.id}`;
    group.userData.buildingId = b.id;

    const cx = (b.tileX + b.width / 2) * tileSize;
    const cz = (b.tileY + b.height / 2) * tileSize;
    const baseY = this.sampleGroundHeight(map, b.tileX, b.tileY, b.width, b.height);

    const colors = BUILDING_COLORS[b.kind] ?? BUILDING_COLORS.residential;
    const footprintW = b.width * tileSize * 0.72;
    const footprintD = b.height * tileSize * 0.72;
    const wallH = b.kind === 'industrial' ? 2.2 : b.kind === 'commercial' ? 2.0 : 1.7;

    // Base/walls
    const bodyGeom = new THREE.BoxGeometry(footprintW, wallH, footprintD);
    const bodyMat = new THREE.MeshStandardMaterial({ color: colors.base, roughness: 0.75, metalness: 0.05 });
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    body.position.set(cx, baseY + wallH / 2, cz);
    body.castShadow = false;
    body.receiveShadow = false;
    group.add(body);

    // Roof
    if (b.kind === 'industrial') {
      // Flat roof with a small chimney
      const roofGeom = new THREE.BoxGeometry(footprintW * 1.02, 0.25, footprintD * 1.02);
      const roofMat = new THREE.MeshStandardMaterial({ color: colors.roof, roughness: 0.8, metalness: 0.1 });
      const roof = new THREE.Mesh(roofGeom, roofMat);
      roof.position.set(cx, baseY + wallH + 0.12, cz);
      group.add(roof);

      const chimneyGeom = new THREE.CylinderGeometry(0.35, 0.45, 1.6, 8);
      const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x8f7f74, roughness: 0.9 });
      const chimney = new THREE.Mesh(chimneyGeom, chimneyMat);
      chimney.position.set(cx + footprintW * 0.2, baseY + wallH + 0.8, cz - footprintD * 0.15);
      group.add(chimney);
    } else {
      // Pitched roof (prism via custom shape)
      const roofH = b.kind === 'commercial' ? 1.1 : 1.3;
      const roofGeom = this.createPrismGeometry(footprintW * 1.06, roofH, footprintD * 1.06);
      const roofMat = new THREE.MeshStandardMaterial({ color: colors.roof, roughness: 0.75, metalness: 0.05 });
      const roof = new THREE.Mesh(roofGeom, roofMat);
      roof.position.set(cx, baseY + wallH, cz);
      group.add(roof);
    }

    // Tiny door marker (faces "access" direction roughly)
    const doorGeom = new THREE.BoxGeometry(0.5, 0.8, 0.15);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x6b5a4a, roughness: 0.9 });
    const door = new THREE.Mesh(doorGeom, doorMat);
    door.position.set(cx, baseY + 0.4, cz + footprintD / 2 + 0.05);
    group.add(door);

    return group;
  }

  private createPrismGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
    // Simple triangular prism roof
    const hw = width / 2;
    const hd = depth / 2;
    const vertices = new Float32Array([
      // front triangle
      -hw, 0, hd,  hw, 0, hd,  0, height, hd,
      // back triangle
      hw, 0, -hd, -hw, 0, -hd, 0, height, -hd,
      // bottom
      -hw, 0, -hd, hw, 0, -hd, hw, 0, hd,
      -hw, 0, -hd, hw, 0, hd, -hw, 0, hd,
      // right slope
      hw, 0, hd, hw, 0, -hd, 0, height, -hd,
      hw, 0, hd, 0, height, -hd, 0, height, hd,
      // left slope
      -hw, 0, -hd, -hw, 0, hd, 0, height, hd,
      -hw, 0, -hd, 0, height, hd, 0, height, -hd,
    ]);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geom.computeVertexNormals();
    return geom;
  }

  private sampleGroundHeight(map: WorldMap, tileX: number, tileY: number, w: number, h: number): number {
    let sum = 0;
    let count = 0;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const t = getTile(map, tileX + dx, tileY + dy);
        if (t) { sum += t.elevation; count++; }
      }
    }
    return count > 0 ? sum / count : 0;
  }

  private buildDecor(map: WorldMap): void {
    // Add a few simple trees on forest/grass tiles (deterministic by position)
    // Keep count modest for performance.
    const { width, height, tileSize } = map;
    const trunkGeom = new THREE.CylinderGeometry(0.18, 0.25, 0.9, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.95 });
    const leafGeom = new THREE.ConeGeometry(0.9, 2.0, 7);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f9f5c, roughness: 0.9 });
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x3e8a57, roughness: 0.9 });

    let treeCount = 0;
    const maxTrees = 260;
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        if (treeCount >= maxTrees) return;
        const t = map.tiles[tileIndex(width, x, y)];
        if (t.buildingId || t.roadId) continue;
        if (t.waterDepth > 0) continue;
        const isForest = t.terrain === 'forest';
        const isGrass = t.terrain === 'grass';
        if (!isForest && !isGrass) continue;
        // deterministic pseudo-random based on position
        const hash = Math.sin(x * 127.1 + y * 311.7 + map.seed * 0.001) * 43758.5453;
        const r = hash - Math.floor(hash);
        const threshold = isForest ? 0.45 : 0.88;
        if (r > threshold) continue;

        const wx = (x + 0.5 + (r - 0.5) * 0.6) * tileSize;
        const wz = (y + 0.5 + ((r * 7) % 1 - 0.5) * 0.6) * tileSize;
        const wy = t.elevation;

        const trunk = new THREE.Mesh(trunkGeom, trunkMat);
        trunk.position.set(wx, wy + 0.45, wz);
        this.decorGroup.add(trunk);

        const leaves = new THREE.Mesh(leafGeom, isForest ? pineMat : leafMat);
        const scale = 0.7 + r * 0.6;
        leaves.scale.set(scale, scale, scale);
        leaves.position.set(wx, wy + 1.5 * scale + 0.35, wz);
        this.decorGroup.add(leaves);
        treeCount++;
      }
    }
  }

  // ── Roads ──

  setRoadNetwork(net: RoadNetwork | null): void {
    this.roadNetwork = net;
    this.rebuildRoadMeshes();
  }

  rebuildRoadMeshes(): void {
    this.clearGroup(this.roadGroup);
    if (!this.map || !this.roadNetwork) return;
    const map = this.map;
    const net = this.roadNetwork;
    const ts = map.tileSize;

    for (const road of net.all()) {
      const tier = getRoadTier(road.tier);
      const x = (road.x + 0.5) * ts;
      const z = (road.y + 0.5) * ts;
      const baseY = this.tileSurfaceY(map, road.x, road.y);
      const isBridge = road.structure === 'bridge';
      const isTunnel = road.structure === 'tunnel';
      const y = isBridge ? Math.max(baseY, map.waterLevel) + 0.9 : baseY + 0.06;

      // Bridge supports
      if (isBridge) {
        const waterSurface = map.waterLevel;
        const supportH = Math.max(0.5, y - baseY + 0.2);
        const supportGeom = new THREE.CylinderGeometry(0.18, 0.25, supportH, 6);
        const supportMat = new THREE.MeshStandardMaterial({ color: 0x9a9a96, roughness: 0.85 });
        for (const [ox, oz] of [[-ts*0.22, -ts*0.22],[ts*0.22,-ts*0.22],[-ts*0.22,ts*0.22],[ts*0.22,ts*0.22]]) {
          const p = new THREE.Mesh(supportGeom, supportMat);
          p.position.set(x+ox, y - supportH/2, z+oz);
          this.roadGroup.add(p);
        }
        // deck underside
        const deckGeom = new THREE.BoxGeometry(ts*0.9, 0.12, ts*0.95);
        const deckMat = new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 0.9 });
        const deck = new THREE.Mesh(deckGeom, deckMat);
        deck.position.set(x, y - 0.1, z);
        this.roadGroup.add(deck);
      }

      // Tunnel portal hint
      if (isTunnel) {
        const portalGeom = new THREE.BoxGeometry(ts*0.9, 1.1, 0.3);
        const portalMat = new THREE.MeshStandardMaterial({ color: 0x6e6a66, roughness: 0.95 });
        const p1 = new THREE.Mesh(portalGeom, portalMat);
        p1.position.set(x, baseY + 0.55, z - ts*0.4);
        this.roadGroup.add(p1);
        const p2 = new THREE.Mesh(portalGeom, portalMat);
        p2.position.set(x, baseY + 0.55, z + ts*0.4);
        this.roadGroup.add(p2);
      }

      // Road surface (connection-aware so 4-way drawing is visible)
      const connDirs = net.connectionDirs(road.x, road.y);
      const hasN = connDirs.includes('N');
      const hasS = connDirs.includes('S');
      const hasE = connDirs.includes('E');
      const hasW = connDirs.includes('W');
      const roadW = ts * (0.52 + tier.lanes * 0.1);
      const surfaceColor = isTunnel ? 0x5a5f66 : isBridge ? 0x8a9096 : tier.color;
      const mat = new THREE.MeshStandardMaterial({ color: surfaceColor, roughness: 0.92, metalness: 0.02 });

      // center
      const centerGeom = new THREE.BoxGeometry(roadW, 0.08, roadW);
      const center = new THREE.Mesh(centerGeom, mat);
      center.position.set(x, y, z);
      center.userData.roadTile = { x: road.x, y: road.y };
      this.roadGroup.add(center);

      const armLen = ts * 0.5;
      const armThickness = roadW;
      const addArm = (dir: 'N'|'S'|'E'|'W') => {
        const horizontal = dir === 'E' || dir === 'W';
        const len = armLen + 0.02;
        const geom = new THREE.BoxGeometry(horizontal ? len : armThickness, 0.08, horizontal ? armThickness : len);
        const arm = new THREE.Mesh(geom, mat);
        const ox = dir === 'E' ? len/2 - 0.01 : dir === 'W' ? -(len/2 - 0.01) : 0;
        const oz = dir === 'S' ? len/2 - 0.01 : dir === 'N' ? -(len/2 - 0.01) : 0;
        arm.position.set(x + ox, y, z + oz);
        arm.userData.roadTile = { x: road.x, y: road.y };
        this.roadGroup.add(arm);
      };
      if (hasN) addArm('N');
      if (hasS) addArm('S');
      if (hasE) addArm('E');
      if (hasW) addArm('W');
      // no connections: show a small "endpoint" nub so it's visible
      if (connDirs.length === 0) {
        const nub = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.08, ts*0.7), mat);
        nub.position.set(x, y, z);
        this.roadGroup.add(nub);
      }

      // Edge/center markings
      const lineMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.8 });
      const dashMat = new THREE.MeshStandardMaterial({ color: 0xf3d36b, roughness: 0.7 });
      const drawMarkings = (horizontal: boolean) => {
        if (road.tier >= 2) {
          const g = new THREE.BoxGeometry(horizontal ? ts*0.7 : 0.08, 0.09, horizontal ? 0.08 : ts*0.7);
          const l = new THREE.Mesh(g, lineMat);
          l.position.set(x, y + 0.01, z);
          this.roadGroup.add(l);
        }
        if (tier.lanes >= 2) {
          const g = new THREE.BoxGeometry(horizontal ? ts*0.35 : 0.12, 0.095, horizontal ? 0.12 : ts*0.35);
          const d = new THREE.Mesh(g, dashMat);
          d.position.set(x, y + 0.015, z);
          this.roadGroup.add(d);
        }
      };
      if (hasE || hasW || (!hasN && !hasS)) drawMarkings(true);
      if (hasN || hasS) drawMarkings(false);

      // Direction arrow for one-way
      if (road.mode === 'one_way' && road.oneWayDir) {
        const arrow = this.createArrowMesh(road.oneWayDir, 0xf7f3e8);
        arrow.position.set(x, y + 0.12, z);
        this.roadGroup.add(arrow);
      }

      // Signal post
      if (road.signal && road.signal.enabled) {
        this.addSignalPost(x, y, z, ts);
      }

      // Stop/Yield/No-entry markers
      if (road.stopSign) this.addSignMarker(x, y, z, 0xd95f5a);
      else if (road.yieldSign) this.addSignMarker(x, y, z, 0xf0c45a);
      else if (road.noEntry) this.addSignMarker(x, y, z, 0xd94a4a);
    }
  }

  setRailNetwork(net: RailNetwork | null): void {
    this.railNetwork = net;
    this.rebuildRailMeshes();
  }

  rebuildRailMeshes(): void {
    this.clearGroup(this.railGroup);
    const map = this.map;
    const net = this.railNetwork;
    if (!map || !net) return;
    const ts = map.tileSize;

    for (const rail of net.all()) {
      const x = (rail.x + 0.5) * ts;
      const z = (rail.y + 0.5) * ts;
      const y = this.tileSurfaceY(map, rail.x, rail.y) + 0.09;

      // sleepers/base
      const baseGeom = new THREE.BoxGeometry(ts * 0.7, 0.06, ts * 0.95);
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x6f5a45, roughness: 0.95 });
      const base = new THREE.Mesh(baseGeom, baseMat);
      base.position.set(x, y, z);
      base.userData.railTile = { x: rail.x, y: rail.y };
      this.railGroup.add(base);

      // rails (two thin bars)
      const railGeom = new THREE.BoxGeometry(0.08, 0.07, ts * 1.0);
      const railMat = new THREE.MeshStandardMaterial({ color: 0xa8adb3, roughness: 0.35, metalness: 0.4 });
      const left = new THREE.Mesh(railGeom, railMat);
      left.position.set(x - 0.18, y + 0.05, z);
      this.railGroup.add(left);
      const right = new THREE.Mesh(railGeom, railMat);
      right.position.set(x + 0.18, y + 0.05, z);
      this.railGroup.add(right);

      // cross direction rails if connected E/W
      const dirs = net.connectionDirs(rail.x, rail.y);
      const hasEW = dirs.includes('E') || dirs.includes('W');
      const hasNS = dirs.includes('N') || dirs.includes('S');
      if (hasEW) {
        const g = new THREE.BoxGeometry(ts * 1.0, 0.07, 0.08);
        const r1 = new THREE.Mesh(g, railMat);
        r1.position.set(x, y + 0.05, z - 0.18);
        this.railGroup.add(r1);
        const r2 = new THREE.Mesh(g, railMat);
        r2.position.set(x, y + 0.05, z + 0.18);
        this.railGroup.add(r2);
      }
      // junction marker
      if (dirs.length >= 3) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 8), new THREE.MeshStandardMaterial({ color: 0xd0c27a }));
        m.position.set(x, y + 0.12, z);
        this.railGroup.add(m);
      }
      // signal
      if (rail.signal?.enabled) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,0.9,6), new THREE.MeshStandardMaterial({color:0x666a70}));
        pole.position.set(x + ts*0.28, y + 0.45, z - ts*0.28);
        this.railGroup.add(pole);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12,8,8), new THREE.MeshStandardMaterial({color:0x7ad0ff, emissive:0x2a6a99}));
        lamp.position.set(x + ts*0.28, y + 0.95, z - ts*0.28);
        this.railGroup.add(lamp);
      }
      void hasNS;
    }
  }

  syncTrains(trains: Train[]): void {
    const map = this.map;
    if (!map) return;
    const seen = new Set<string>();
    const ts = map.tileSize;

    for (const train of trains) {
      seen.add(train.id);
      let obj = this.trainMeshes.get(train.id);
      if (!obj) {
        obj = this.createTrainMesh(train.color);
        this.trainMeshes.set(train.id, obj);
        this.trainGroup.add(obj);
      }
      const wx = (train.worldX + 0.5) * ts;
      const wz = (train.worldZ + 0.5) * ts;
      const wy = this.tileSurfaceY(map, Math.round(train.tileX), Math.round(train.tileY)) + 0.35;
      obj.position.set(wx, wy, wz);

      const nextIdx = Math.min(train.path.length - 1, train.pathIndex + 1);
      const next = train.path[nextIdx];
      const cur = train.path[train.pathIndex] ?? next;
      if (next && cur) {
        const dx = next.x - cur.x;
        const dz = next.y - cur.y;
        if (dx !== 0 || dz !== 0) obj.rotation.y = Math.atan2(dx, dz);
      }
    }

    for (const [id, obj] of this.trainMeshes.entries()) {
      if (seen.has(id)) continue;
      this.trainGroup.remove(obj);
      obj.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as any;
        if (Array.isArray(mat)) mat.forEach((mm: any) => mm.dispose?.());
        else mat?.dispose?.();
      });
      this.trainMeshes.delete(id);
    }
  }

  private createTrainMesh(color: number): THREE.Object3D {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.7, 1.6),
      new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 }),
    );
    body.position.y = 0.35;
    body.castShadow = false;
    body.receiveShadow = false;
    g.add(body);
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.55, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xdbe7f2, roughness: 0.4, metalness: 0.1 }),
    );
    cab.position.set(0, 0.75, -0.35);
    g.add(cab);
    return g;
  }

  setSeaNetwork(net: SeaNetwork | null): void {
    this.seaNetwork = net;
    this.rebuildSeaMeshes();
  }

  rebuildSeaMeshes(): void {
    this.clearGroup(this.seaGroup);
    const map = this.map;
    const net = this.seaNetwork;
    if (!map || !net) return;
    const ts = map.tileSize;
    const waterY = map.waterLevel + 0.08;

    const drawRoute = (wps: {x:number;y:number}[], color: number, dashed: boolean) => {
      if (wps.length < 2) return;
      const pts: THREE.Vector3[] = [];
      for (const wp of wps) pts.push(new THREE.Vector3((wp.x+0.5)*ts, waterY, (wp.y+0.5)*ts));
      const geom = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: dashed ? 0.7 : 0.95 });
      const line = new THREE.Line(geom, mat);
      this.seaGroup.add(line);
    };

    for (const route of net.routes) {
      drawRoute(route.waypoints, 0x7fe3ff, false);
      for (const wp of route.waypoints) {
        const buoy = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.18, 0.6, 8),
          new THREE.MeshStandardMaterial({ color: 0xf2b84a, roughness: 0.5 }),
        );
        buoy.position.set((wp.x+0.5)*ts, waterY + 0.3, (wp.y+0.5)*ts);
        this.seaGroup.add(buoy);
      }
    }

    // Draft
    if (net.draft.waypoints.length > 0) {
      drawRoute(net.draft.waypoints, 0xffffff, true);
      net.draft.waypoints.forEach((wp, idx) => {
        const selected = net.draft.selectedWaypointIndex === idx;
        const buoy = new THREE.Mesh(
          new THREE.SphereGeometry(selected ? 0.32 : 0.22, 10, 10),
          new THREE.MeshStandardMaterial({ color: selected ? 0xffe07a : 0xffffff, emissive: selected ? 0x665200 : 0x000000 }),
        );
        buoy.position.set((wp.x+0.5)*ts, waterY + 0.25, (wp.y+0.5)*ts);
        this.seaGroup.add(buoy);
      });
    }
  }

  syncShips(ships: Ship[]): void {
    const map = this.map;
    if (!map) return;
    const seen = new Set<string>();
    const ts = map.tileSize;
    const waterY = map.waterLevel + 0.15;

    for (const ship of ships) {
      seen.add(ship.id);
      let obj = this.shipMeshes.get(ship.id);
      if (!obj) {
        obj = this.createShipMesh();
        this.shipMeshes.set(ship.id, obj);
        this.shipGroup.add(obj);
      }
      const wx = (ship.worldX + 0.5) * ts;
      const wz = (ship.worldZ + 0.5) * ts;
      obj.position.set(wx, waterY, wz);
    }

    for (const [id, obj] of this.shipMeshes.entries()) {
      if (seen.has(id)) continue;
      this.shipGroup.remove(obj);
      obj.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as any;
        if (Array.isArray(mat)) mat.forEach((mm: any) => mm.dispose?.());
        else mat?.dispose?.();
      });
      this.shipMeshes.delete(id);
    }
  }

  private createShipMesh(): THREE.Object3D {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.35, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x6e7f8f, roughness: 0.55, metalness: 0.1 }),
    );
    hull.position.y = 0.15;
    g.add(hull);
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.45, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.6 }),
    );
    cabin.position.set(0, 0.45, -0.2);
    g.add(cabin);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6),
      new THREE.MeshStandardMaterial({ color: 0xd8d8d8 }),
    );
    mast.position.set(0, 0.75, 0.2);
    g.add(mast);
    return g;
  }

  private tileSurfaceY(map: WorldMap, x: number, y: number): number {
    const t = map.tiles[y * map.width + x];
    return t ? t.elevation : 0;
  }

  private roadSurfaceY(map: WorldMap, x: number, y: number): number {
    const base = this.tileSurfaceY(map, x, y);
    const road = this.roadNetwork?.get(x, y);
    if (road?.structure === 'bridge') {
      return Math.max(base, map.waterLevel) + 0.9;
    }
    return base + 0.06;
  }

  private createArrowMesh(dir: 'N'|'E'|'S'|'W', color: number): THREE.Mesh {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.35);
    shape.lineTo(0.22, -0.15);
    shape.lineTo(0.06, -0.05);
    shape.lineTo(0.06, -0.35);
    shape.lineTo(-0.06, -0.35);
    shape.lineTo(-0.06, -0.05);
    shape.lineTo(-0.22, -0.15);
    shape.closePath();
    const geom = new THREE.ShapeGeometry(shape);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geom, mat);
    const rot: Record<string, number> = { N: Math.PI, S: 0, E: -Math.PI / 2, W: Math.PI / 2 };
    mesh.rotation.y = rot[dir] ?? 0;
    return mesh;
  }

  private addSignalPost(x: number, baseY: number, z: number, ts: number): void {
    const poleGeom = new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x555b61, roughness: 0.7 });
    const pole = new THREE.Mesh(poleGeom, poleMat);
    pole.position.set(x + ts * 0.25, baseY + 0.6, z + ts * 0.25);
    this.roadGroup.add(pole);

    const headGeom = new THREE.BoxGeometry(0.22, 0.5, 0.22);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x33383d, roughness: 0.6 });
    const head = new THREE.Mesh(headGeom, headMat);
    head.position.set(x + ts * 0.25, baseY + 1.25, z + ts * 0.25);
    this.roadGroup.add(head);

    const lightGeom = new THREE.SphereGeometry(0.07, 8, 8);
    const gMat = new THREE.MeshBasicMaterial({ color: 0x5ad38a });
    const g = new THREE.Mesh(lightGeom, gMat);
    g.position.set(x + ts * 0.25, baseY + 1.15, z + ts * 0.25 + 0.12);
    this.roadGroup.add(g);
    const rMat = new THREE.MeshBasicMaterial({ color: 0xe86a5a });
    const r = new THREE.Mesh(lightGeom, rMat);
    r.position.set(x + ts * 0.25, baseY + 1.35, z + ts * 0.25 + 0.12);
    this.roadGroup.add(r);
  }

  private addSignMarker(x: number, baseY: number, z: number, color: number): void {
    const poleGeom = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x777d82, roughness: 0.7 });
    const pole = new THREE.Mesh(poleGeom, poleMat);
    pole.position.set(x - 0.55, baseY + 0.45, z - 0.55);
    this.roadGroup.add(pole);
    const signGeom = new THREE.BoxGeometry(0.35, 0.35, 0.06);
    const signMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
    const sign = new THREE.Mesh(signGeom, signMat);
    sign.position.set(x - 0.55, baseY + 0.95, z - 0.55);
    this.roadGroup.add(sign);
  }

  // ── Vehicles ──

  syncVehicles(vehicles: Vehicle[]): void {
    if (!this.map) return;
    const map = this.map;
    const ts = map.tileSize;
    const seen = new Set<string>();

    for (const v of vehicles) {
      seen.add(v.id);
      let obj = this.vehicleMeshes.get(v.id);
      if (!obj) {
        obj = this.createVehicleMesh(v);
        this.vehicleMeshes.set(v.id, obj);
        this.vehicleGroup.add(obj);
      }
      const wx = (v.worldX + 0.5) * ts;
      const wz = (v.worldZ + 0.5) * ts;
      const tileX = Math.floor(Math.max(0, Math.min(map.width - 1, Math.round(v.worldX))));
      const tileY = Math.floor(Math.max(0, Math.min(map.height - 1, Math.round(v.worldZ))));
      const wy = this.roadSurfaceY(map, tileX, tileY) + 0.28;
      obj.position.set(wx, wy, wz);

      if (v.dir) {
        const rot: Record<string, number> = { N: Math.PI, S: 0, E: -Math.PI / 2, W: Math.PI / 2 };
        obj.rotation.y = rot[v.dir] ?? obj.rotation.y;
      }
      if (v.state === 'waiting') {
        obj.position.y = wy - 0.02;
      }
    }

    for (const [id, obj] of Array.from(this.vehicleMeshes.entries())) {
      if (seen.has(id)) continue;
      this.vehicleGroup.remove(obj);
      obj.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      this.vehicleMeshes.delete(id);
    }
  }

  private createVehicleMesh(v: Vehicle): THREE.Group {
    const g = new THREE.Group();
    const isTruck = v.kind === 'truck';
    const bodyLen = isTruck ? 0.9 : 0.7;
    const bodyW = isTruck ? 0.5 : 0.45;
    const bodyH = isTruck ? 0.45 : 0.35;
    const bodyGeom = new THREE.BoxGeometry(bodyW, bodyH, bodyLen);
    const bodyMat = new THREE.MeshStandardMaterial({ color: v.color, roughness: 0.6, metalness: 0.1 });
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    body.position.y = bodyH / 2;
    g.add(body);

    const cabGeom = new THREE.BoxGeometry(bodyW * 0.85, bodyH * 0.7, bodyLen * 0.4);
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xdfeaf0, roughness: 0.4, metalness: 0.2 });
    const cab = new THREE.Mesh(cabGeom, cabMat);
    cab.position.set(0, bodyH + (bodyH * 0.35) / 2, isTruck ? -bodyLen * 0.18 : -bodyLen * 0.05);
    g.add(cab);

    const wheelGeom = new THREE.BoxGeometry(0.12, 0.16, 0.18);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.9 });
    const positions = [
      [-bodyW / 2, 0.08, bodyLen * 0.28],
      [bodyW / 2, 0.08, bodyLen * 0.28],
      [-bodyW / 2, 0.08, -bodyLen * 0.28],
      [bodyW / 2, 0.08, -bodyLen * 0.28],
    ];
    for (const [wx, wy, wz] of positions) {
      const w = new THREE.Mesh(wheelGeom, wheelMat);
      w.position.set(wx, wy, wz);
      g.add(w);
    }
    return g;
  }



  private updateCameraPosition(): void {
    const { target, distance, yaw, pitch } = this.cam;
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const x = target.x + distance * cosPitch * Math.sin(yaw);
    const y = target.y + distance * sinPitch;
    const z = target.z + distance * cosPitch * Math.cos(yaw);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(target);
  }

  // ── Input / picking ──

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private unbindEvents(): void {
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private readonly onResize = (): void => {
    this.resize();
  };

  private readonly onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.dragButton = e.button;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPaintKey = null;
    this.lastDragTile = null;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    // Immediate paint on click start for build tools
    if (this.dragPaintEnabled && e.button === 0 && !e.shiftKey) {
      const tile = this.pickTile(e);
      if (tile) {
        this.lastPaintKey = `${tile.x},${tile.y}`;
        this.lastDragTile = { x: tile.x, y: tile.y };
        this.callbacks.onTileDrag?.(tile);
      }
    }
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.dragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.dragButton === 2 || this.dragButton === 1 || e.shiftKey) {
        // Rotate
        this.cam.yaw -= dx * 0.005;
        this.cam.pitch = Math.max(0.35, Math.min(1.25, this.cam.pitch + dy * 0.003));
      } else if (this.dragPaintEnabled && this.dragButton === 0) {
        // Paint/drag place with line interpolation (prevents gaps and makes straight lines).
        const tile = this.pickTile(e);
        if (tile) {
          const key = `${tile.x},${tile.y}`;
          if (key !== this.lastPaintKey) {
            const from = this.lastDragTile;
            this.lastPaintKey = key;
            this.lastDragTile = { x: tile.x, y: tile.y };
            if (from) {
              const steps = Math.max(Math.abs(tile.x - from.x), Math.abs(tile.y - from.y));
              for (let i = 1; i <= steps; i++) {
                const ix = Math.round(from.x + ((tile.x - from.x) * i) / steps);
                const iy = Math.round(from.y + ((tile.y - from.y) * i) / steps);
                const it = this.map ? this.map.tiles[iy * this.map.width + ix] : null;
                if (it) this.callbacks.onTileDrag?.(it);
              }
            } else {
              this.callbacks.onTileDrag?.(tile);
            }
          }
        }
      } else {
        // Pan
        this.panByPixels(dx, dy);
      }
      return;
    }

    this.updateHover(e);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const wasDragging = this.dragging;
    this.dragging = false;
    if (!wasDragging) return;
    const dx = e.clientX - this.pointerDownX;
    const dy = e.clientY - this.pointerDownY;
    const moved = Math.sqrt(dx * dx + dy * dy);
    if (moved < 5 && this.dragButton === 0) {
      if (!this.dragPaintEnabled) {
        this.handleClick(e);
      }
      // In paint mode, action was already handled on pointer down.
    }
  };

  private readonly onPointerLeave = (): void => {
    this.dragging = false;
    this.hoveredTile = null;
    this.hoverMarker.visible = false;
    this.callbacks.onTileHover?.(null);
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const delta = Math.sign(e.deltaY);
    const zoomFactor = 1 + delta * 0.12;
    this.cam.distance = Math.max(this.cam.minDistance, Math.min(this.cam.maxDistance, this.cam.distance * zoomFactor));
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const key = e.key.toLowerCase();
    if (key === 'q') this.cam.yaw += 0.08;
    if (key === 'e') this.cam.yaw -= 0.08;
    if (key === 'r') this.resetCamera();
    if (key === 'arrowleft') this.panCamera(-2, 0);
    if (key === 'arrowright') this.panCamera(2, 0);
    if (key === 'arrowup') this.panCamera(0, -2);
    if (key === 'arrowdown') this.panCamera(0, 2);
  };

  private panByPixels(dx: number, dy: number): void {
    // Pan in camera space along ground plane.
    const scale = this.cam.distance * 0.0022;
    const sinYaw = Math.sin(this.cam.yaw);
    const cosYaw = Math.cos(this.cam.yaw);
    // Move target opposite to drag direction
    const worldDx = -(dx * cosYaw - dy * sinYaw) * scale * 60;
    const worldDz = -(dx * -sinYaw - dy * cosYaw) * scale * 60;
    this.cam.target.x += worldDx;
    this.cam.target.z += worldDz;
    this.clampTarget();
  }

  private panCamera(dx: number, dz: number): void {
    this.cam.target.x += dx;
    this.cam.target.z += dz;
    this.clampTarget();
  }

  private clampTarget(): void {
    if (!this.map) return;
    const maxX = this.map.width * this.map.tileSize;
    const maxZ = this.map.height * this.map.tileSize;
    this.cam.target.x = Math.max(0, Math.min(maxX, this.cam.target.x));
    this.cam.target.z = Math.max(0, Math.min(maxZ, this.cam.target.z));
  }

  private updateHover(e: PointerEvent): void {
    const tile = this.pickTile(e);
    if (tile !== this.hoveredTile) {
      this.hoveredTile = tile;
      this.updateHoverMarker();
      this.callbacks.onTileHover?.(tile);
    }
  }

  private handleClick(e: PointerEvent): void {
    const tile = this.pickTile(e);
    this.selectedTile = tile;
    this.updateSelectMarker();
    const building = this.getBuildingAtTile(tile);
    this.callbacks.onTileClick?.(tile, building);
  }

  private pickTile(e: PointerEvent): Tile | null {
    if (!this.map) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Raycast against terrain mesh
    if (this.terrainMesh) {
      const hits = this.raycaster.intersectObject(this.terrainMesh, false);
      if (hits.length > 0) {
        const p = hits[0].point;
        return this.worldToTile(p.x, p.z);
      }
    }
    // Fallback: intersect ground plane
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return this.worldToTile(hit.x, hit.z);
    }
    return null;
  }

  private worldToTile(wx: number, wz: number): Tile | null {
    if (!this.map) return null;
    const tx = Math.floor(wx / this.map.tileSize);
    const ty = Math.floor(wz / this.map.tileSize);
    if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return null;
    return this.map.tiles[tileIndex(this.map.width, tx, ty)];
  }

  private tileToWorldCenter(tile: Tile): { x: number; y: number; z: number } {
    if (!this.map) return { x: 0, y: 0, z: 0 };
    return {
      x: (tile.x + 0.5) * this.map.tileSize,
      y: tile.elevation + 0.08,
      z: (tile.y + 0.5) * this.map.tileSize,
    };
  }

  private updateHoverMarker(): void {
    if (!this.hoveredTile || !this.map) {
      this.hoverMarker.visible = false;
      return;
    }
    const p = this.tileToWorldCenter(this.hoveredTile);
    this.hoverMarker.visible = true;
    this.hoverMarker.position.set(p.x, p.y, p.z);
    this.hoverMarker.scale.set(this.map.tileSize, 1, this.map.tileSize);
  }

  private updateSelectMarker(): void {
    if (!this.selectedTile || !this.map) {
      this.selectMarker.visible = false;
      return;
    }
    const p = this.tileToWorldCenter(this.selectedTile);
    this.selectMarker.visible = true;
    this.selectMarker.position.set(p.x, p.y + 0.02, p.z);
    this.selectMarker.scale.set(this.map.tileSize, 1, this.map.tileSize);
  }

  private getBuildingAtTile(tile: Tile | null): Building | null {
    if (!tile || !this.map || !tile.buildingId) return null;
    return this.map.buildings.find((b) => b.id === tile.buildingId) ?? null;
  }
}
