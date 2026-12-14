import * as THREE from 'three';
import { SCENERY_CATALOG, FACILITY_CATALOG } from './catalog.js';
import { inPlot, plotSize } from '../econ/state.js';

export const CELL = 2;

export function cellKey(x, z) { return `${x},${z}`; }

const THEME_COLORS = {
  standard: 0x8a6f4d, western: 0x9c6b3f, medieval: 0x6d6d78, futuristic: 0x39d0ff,
  jungle: 0x4d7a3a, fantasy: 0xb07cf7, industrial: 0x707a88, space: 0x8f9bb3,
};

export class ParkBuilder {
  constructor(scene, state) {
    this.scene = scene;
    this.state = state;
    this.pathMesh = null;
    this.pathDirty = true;
    this.flowCache = new Map();
    this.sceneryGroup = new THREE.Group();
    this.facilityGroup = new THREE.Group();
    this.litterGroup = new THREE.Group();
    this.entranceMarker = null;
    scene.add(this.sceneryGroup, this.facilityGroup, this.litterGroup);
  }

  invalidateFlow() { this.flowCache.clear(); }

  gridCells() { return Object.keys(this.state.paths); }

  hasPath(x, z) { return cellKey(x, z) in this.state.paths; }

  addPath(x, z) {
    if (!inPlot(this.state, x * CELL, z * CELL)) return { ok: false, msg: 'Hors du terrain' };
    const k = cellKey(x, z);
    if (this.state.paths[k]) return { ok: false, msg: 'Chemin déjà présent' };
    this.state.paths[k] = { x, z };
    this.pathDirty = true;
    this.invalidateFlow();
    return { ok: true };
  }

  removePath(x, z) {
    const k = cellKey(x, z);
    if (!this.state.paths[k]) return { ok: false, msg: 'Pas de chemin ici' };
    delete this.state.paths[k];
    this.pathDirty = true;
    this.invalidateFlow();
    return { ok: true };
  }

  snapToCell(point) {
    const x = Math.round(point.x / CELL);
    const z = Math.round(point.z / CELL);
    return { x, z, wx: x * CELL, wz: z * CELL };
  }

  nearestPathCell(wx, wz) {
    let best = null, bestD = Infinity;
    for (const k in this.state.paths) {
      const c = this.state.paths[k];
      const d = (c.x * CELL - wx) ** 2 + (c.z * CELL - wz) ** 2;
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  flowField(targetX, targetZ) {
    const tk = cellKey(targetX, targetZ);
    if (this.flowCache.has(tk)) return this.flowCache.get(tk);
    const dist = new Map();
    if (!this.state.paths[tk]) return dist;
    const queue = [[targetX, targetZ]];
    dist.set(tk, 0);
    while (queue.length > 0) {
      const [cx, cz] = queue.shift();
      const d = dist.get(cellKey(cx, cz));
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = cellKey(cx + dx, cz + dz);
        if (this.state.paths[nk] && !dist.has(nk)) {
          dist.set(nk, d + 1);
          queue.push([cx + dx, cz + dz]);
        }
      }
    }
    this.flowCache.set(tk, dist);
    return dist;
  }

  nextStepToward(fromX, fromZ, field) {
    let best = null, bestD = field.get(cellKey(fromX, fromZ)) ?? Infinity;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nk = cellKey(fromX + dx, fromZ + dz);
      const d = field.get(nk);
      if (d !== undefined && d < bestD) { bestD = d; best = { x: fromX + dx, z: fromZ + dz }; }
    }
    return best;
  }

  rebuildPaths() {
    if (!this.pathDirty) return;
    this.pathDirty = false;
    if (this.pathMesh) {
      this.scene.remove(this.pathMesh);
      this.pathMesh.geometry.dispose();
      this.pathMesh = null;
    }
    const keys = Object.keys(this.state.paths);
    if (keys.length === 0) return;
    const geo = new THREE.BoxGeometry(CELL, 0.12, CELL);
    const mat = new THREE.MeshStandardMaterial({ color: 0xb9ac96, roughness: 0.95 });
    const mesh = new THREE.InstancedMesh(geo, mat, keys.length);
    mesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    keys.forEach((k, i) => {
      const c = this.state.paths[k];
      m.setPosition(c.x * CELL, 0.06, c.z * CELL);
      mesh.setMatrixAt(i, m);
    });
    this.scene.add(mesh);
    this.pathMesh = mesh;
  }

  placeScenery(itemId, theme, point) {
    const item = SCENERY_CATALOG.find(s => s.id === itemId);
    if (!item) return { ok: false, msg: 'Objet inconnu' };
    if (!inPlot(this.state, point.x, point.z)) return { ok: false, msg: 'Hors du terrain' };
    const obj = this.buildSceneryMesh(itemId, theme);
    obj.position.set(point.x, 0, point.z);
    obj.rotation.y = Math.random() * Math.PI * 2;
    this.sceneryGroup.add(obj);
    const entry = { id: `sc_${Math.random().toString(36).slice(2, 9)}`, item: itemId, theme, x: point.x, z: point.z, boost: item.boost };
    this.state.scenery.push(entry);
    return { ok: true, entry };
  }

  removeScenery(id) {
    const idx = this.state.scenery.findIndex(s => s.id === id);
    if (idx < 0) return false;
    this.state.scenery.splice(idx, 1);
    this.rebuildSceneryMeshes();
    return true;
  }

  rebuildSceneryMeshes() {
    this.sceneryGroup.clear();
    for (const s of this.state.scenery) {
      const obj = this.buildSceneryMesh(s.item, s.theme);
      obj.position.set(s.x, 0, s.z);
      this.sceneryGroup.add(obj);
    }
  }

  placeFacility(fid, point) {
    const f = FACILITY_CATALOG.find(x => x.id === fid);
    if (!f) return { ok: false, msg: 'Bâtiment inconnu' };
    if (!inPlot(this.state, point.x, point.z)) return { ok: false, msg: 'Hors du terrain' };
    if (fid === 'entrance' && this.state.facilities.some(x => x.fid === 'entrance')) {
      return { ok: false, msg: 'Une seule entrée autorisée' };
    }
    const cell = this.snapToCell(point);
    const obj = this.buildFacilityMesh(fid);
    obj.position.set(cell.wx, 0, cell.wz);
    this.facilityGroup.add(obj);
    const entry = { id: `fa_${Math.random().toString(36).slice(2, 9)}`, fid, x: cell.wx, z: cell.wz, cx: cell.x, cz: cell.z };
    this.state.facilities.push(entry);
    this.invalidateFlow();
    return { ok: true, entry };
  }

  removeFacility(id) {
    const idx = this.state.facilities.findIndex(f => f.id === id);
    if (idx < 0) return false;
    const [removed] = this.state.facilities.splice(idx, 1);
    this.rebuildFacilityMeshes();
    this.invalidateFlow();
    return true;
  }

  rebuildFacilityMeshes() {
    this.facilityGroup.clear();
    for (const f of this.state.facilities) {
      const obj = this.buildFacilityMesh(f.fid);
      obj.position.set(f.x, 0, f.z);
      this.facilityGroup.add(obj);
    }
  }

  facilityById(id) {
    return this.state.facilities.find(f => f.id === id);
  }

  facilitiesOfType(fid) {
    return this.state.facilities.filter(f => f.fid === fid);
  }

  addLitter(x, z) {
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.18),
      new THREE.MeshStandardMaterial({ color: 0xc2b27a })
    );
    mesh.position.set(x + (Math.random() - 0.5), 0.2, z + (Math.random() - 0.5));
    this.litterGroup.add(mesh);
    const entry = { id: `li_${Math.random().toString(36).slice(2, 9)}`, x: mesh.position.x, z: mesh.position.z, mesh };
    this.state.litter.push(entry);
    return entry;
  }

  removeLitter(id) {
    const idx = this.state.litter.findIndex(l => l.id === id);
    if (idx < 0) return false;
    const [l] = this.state.litter.splice(idx, 1);
    this.litterGroup.remove(l.mesh);
    return true;
  }

  sceneryBonusNear(x, z, radius = 18, doubleBonus = false) {
    let sum = 0;
    for (const s of this.state.scenery) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < radius) sum += s.boost;
    }
    const mult = doubleBonus ? 0.04 : 0.02;
    return Math.min(sum * mult, doubleBonus ? 1.4 : 0.8);
  }

  buildSceneryMesh(itemId, theme) {
    const g = new THREE.Group();
    const accent = THEME_COLORS[theme] ?? 0x8a6f4d;
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
    const green = mat(0x3f7a34);
    const darkGreen = mat(0x2d5c26);
    const wood = mat(0x8a6242);
    const stone = mat(0x8b8f99);
    const metal = new THREE.MeshStandardMaterial({ color: accent, metalness: 0.6, roughness: 0.4 });
    const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh; };

    switch (itemId) {
      case 'tree': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.6, 6), wood), 0, 0.8, 0);
        add(new THREE.Mesh(new THREE.SphereGeometry(1.3, 8, 6), green), 0, 2.3, 0);
        break;
      }
      case 'pine': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.2, 6), wood), 0, 0.6, 0);
        add(new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.6, 7), darkGreen), 0, 2.4, 0);
        break;
      }
      case 'bush':
        add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 7, 5), darkGreen), 0, 0.55, 0);
        break;
      case 'flowerbed': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 0.25, 8), mat(0x6b4f3a)), 0, 0.12, 0);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 4), mat([0xe57373, 0xffd54f, 0xf06292][i % 3])), Math.cos(a) * 0.55, 0.35, Math.sin(a) * 0.55);
        }
        break;
      }
      case 'rock':
        add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.8), stone), 0, 0.45, 0);
        break;
      case 'lamp': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.8, 5), metal), 0, 1.4, 0);
        add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe28a, emissiveIntensity: 0.8 })), 0, 2.9, 0);
        break;
      }
      case 'bench': {
        add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.5), wood), 0, 0.45, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.08), wood), 0, 0.7, -0.22);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.45), stone), -0.7, 0.22, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.45), stone), 0.7, 0.22, 0);
        break;
      }
      case 'bin':
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.8, 8), metal), 0, 0.4, 0);
        break;
      case 'cactus':
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.2, 4, 8), mat(0x4e8f3d)), 0, 1, 0);
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 4, 8), mat(0x4e8f3d)), 0.45, 1.1, 0);
        break;
      case 'barrel':
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.9, 9), wood), 0, 0.45, 0);
        break;
      case 'totem':
        add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.2, 0.6), wood), 0, 1.1, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.7), mat(0xc0392b)), 0, 1.9, 0);
        break;
      case 'banner': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), stone), 0, 1.3, 0);
        add(new THREE.Mesh(new THREE.PlaneGeometry(1, 0.8), new THREE.MeshStandardMaterial({ color: accent, side: THREE.DoubleSide })), 0.5, 2, 0);
        break;
      }
      case 'statue':
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.5, 8), stone), 0, 0.25, 0);
        add(new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 8), mat(0xb9c0cc)), 0, 1.15, 0);
        add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mat(0xb9c0cc)), 0, 1.95, 0);
        break;
      case 'torch': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 5), wood), 0, 0.7, 0);
        add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 5), new THREE.MeshStandardMaterial({ color: 0xff8c42, emissive: 0xff6a00, emissiveIntensity: 1 })), 0, 1.55, 0);
        break;
      }
      case 'neon': {
        add(new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.08, 8, 18), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.4 })), 0, 1.6, 0);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.4, 5), metal), 0, 0.7, 0);
        break;
      }
      case 'holo': {
        add(new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 8), new THREE.MeshStandardMaterial({ color: accent, transparent: true, opacity: 0.55, emissive: accent, emissiveIntensity: 0.9 })), 0, 1.4, 0);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.3, 8), metal), 0, 0.15, 0);
        break;
      }
      case 'palmtree': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.6, 6), wood), 0, 1.3, 0);
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2;
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.4), darkGreen);
          leaf.position.set(Math.cos(a) * 0.7, 2.6, Math.sin(a) * 0.7);
          leaf.rotation.y = -a;
          leaf.rotation.z = 0.4;
          g.add(leaf);
        }
        break;
      }
      case 'vine':
        add(new THREE.Mesh(new THREE.TorusKnotGeometry(0.5, 0.1, 40, 6), darkGreen), 0, 1.3, 0);
        break;
      case 'fountain': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.5, 12), stone), 0, 0.25, 0);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10), stone), 0, 0.8, 0);
        const water = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshStandardMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.7 }));
        add(water, 0, 1.5, 0);
        break;
      }
      case 'crystal': {
        add(new THREE.Mesh(new THREE.OctahedronGeometry(0.9), new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 })), 0, 1, 0);
        break;
      }
      case 'gear': {
        add(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.18, 8, 10), metal), 0, 1.2, 0);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.6, 6), stone), 0, 1.3, 0);
        break;
      }
      case 'pipe': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.4, 8), metal), 0, 1.2, 0);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 8), metal), 0.7, 0.8, 0).rotation.z = Math.PI / 2;
        break;
      }
      case 'satellite': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.2, 5), metal), 0, 1.1, 0);
        add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe8ecf4)), 0, 2.3, 0);
        break;
      }
      case 'moonrock':
        add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.75), mat(0xb9c0cc)), 0, 0.5, 0);
        break;
      default:
        add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), stone), 0, 0.4, 0);
    }
    return g;
  }

  buildFacilityMesh(fid) {
    const g = new THREE.Group();
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
    const walls = mat(0xd8cfc0);
    const roof = mat(0xa8503c);
    const add = (mesh, x = 0, y = 0, z = 0) => { mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh; };

    switch (fid) {
      case 'entrance': {
        add(new THREE.Mesh(new THREE.BoxGeometry(6, 0.3, 4), mat(0xb9ac96)), 0, 0.15, 0);
        for (const sx of [-2.6, 2.6]) {
          add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 0.5), walls), sx, 2.1, -1.5);
          add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 0.5), walls), sx, 2.1, 1.5);
        }
        add(new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.5, 4.4), roof), 0, 4.4, 0);
        add(new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.7), new THREE.MeshStandardMaterial({ color: 0xffb347 })), 0, 3.6, 2.2);
        break;
      }
      case 'food_stand':
        add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.9, 2.2), walls), 0, 0.95, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.2, 2.7), roof), 0, 2.1, 0);
        add(new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), mat(0xffd54f)), 0, 1.4, 1.12);
        break;
      case 'restaurant':
        add(new THREE.Mesh(new THREE.BoxGeometry(4.5, 2.6, 3.6), walls), 0, 1.3, 0);
        add(new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.4, 4), roof), 0, 3.3, 0).rotation.y = Math.PI / 4;
        add(new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), mat(0xe57373)), 0, 1.9, 1.82);
        break;
      case 'drink_shop':
        add(new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2, 10), walls), 0, 1, 0);
        add(new THREE.Mesh(new THREE.ConeGeometry(1.7, 0.9, 10), roof), 0, 2.45, 0);
        break;
      case 'souvenir':
        add(new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 2.6), walls), 0, 1.1, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.25, 3.1), mat(0x4f7a9c)), 0, 2.35, 0);
        break;
      case 'toilets':
        add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2), mat(0x9fb8c9)), 0, 1.1, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.2, 2.4), mat(0x54707f)), 0, 2.3, 0);
        break;
      case 'first_aid':
        add(new THREE.Mesh(new THREE.BoxGeometry(2.8, 2, 2.4), mat(0xe8ecf4)), 0, 1, 0);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.02), mat(0xe57373)), 0, 1.4, 1.21);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.02), mat(0xe57373)), 0, 1.4, 1.21);
        break;
      default:
        add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), walls), 0, 1, 0);
    }
    return g;
  }
}
