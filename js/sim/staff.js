import * as THREE from 'three';
import { choice, gauss } from '../utils.js';
import { STAFF_ROLES } from '../park/catalog.js';
import { plotSize } from '../econ/state.js';

const ROLE_COLORS = {
  technician: 0xffd54f,
  mechanic: 0x4fc3f7,
  security: 0x5c6bc0,
  cleaner: 0x7cd67c,
  manager: 0xf78c6b,
};

let nameCounter = 0;
const FIRST = ['Alex', 'Sam', 'Léa', 'Max', 'Nina', 'Tom', 'Zoé', 'Lucas', 'Emma', 'Hugo', 'Iris', 'Nolan'];
const LAST = ['Martin', 'Dubois', 'Moreau', 'Petit', 'Roux', 'Fontaine', 'Chevalier', 'Barbier'];

export function hireStaff(role, state) {
  const def = STAFF_ROLES[role];
  if (!def) return null;
  const efficiency = clampGauss(1.0, 0.18);
  const s = {
    id: `st_${++nameCounter}_${Math.random().toString(36).slice(2, 6)}`,
    role,
    name: `${choice(FIRST)} ${choice(LAST)}`,
    efficiency,
    salary: Math.round(def.salary * efficiency),
    pos: new THREE.Vector3(0, 0, 0),
    state: 'idle',
    target: null,
    workTimer: 0,
    workTarget: null,
  };
  state.staff.push(s);
  return s;
}

function clampGauss(mean, sd) {
  return Math.max(0.55, Math.min(1.5, gauss(mean, sd)));
}

export class StaffManager {
  constructor(scene, state, builder) {
    this.scene = scene;
    this.state = state;
    this.builder = builder;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.meshes = new Map();
  }

  syncMeshes() {
    const alive = new Set(this.state.staff.map(s => s.id));
    for (const [id, mesh] of this.meshes) {
      if (!alive.has(id)) {
        this.group.remove(mesh);
        this.meshes.delete(id);
      }
    }
    for (const s of this.state.staff) {
      if (!this.meshes.has(s.id)) {
        const color = ROLE_COLORS[s.role] || 0xcccccc;
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.26, 0.7, 3, 8),
          new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
        );
        body.position.y = 0.85;
        body.castShadow = true;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.2, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xe0b590 })
        );
        head.position.y = 1.45;
        g.add(body, head);
        this.group.add(g);
        this.meshes.set(s.id, g);
      }
    }
  }

  counts() {
    const c = { technician: 0, mechanic: 0, security: 0, cleaner: 0, manager: 0 };
    for (const s of this.state.staff) c[s.role] = (c[s.role] || 0) + 1;
    return c;
  }

  update(dt) {
    this.syncMeshes();
    const half = plotSize(this.state) / 2 - 3;
    for (const s of this.state.staff) {
      const mesh = this.meshes.get(s.id);
      switch (s.role) {
        case 'cleaner': this.updateCleaner(s, dt); break;
        case 'mechanic': this.updateMechanic(s, dt); break;
        default: this.updateWanderer(s, dt, half); break;
      }
      if (mesh) {
        mesh.position.set(s.pos.x, 0, s.pos.z);
      }
    }
  }

  moveToward(s, dt, speed = 2.0) {
    if (!s.target) return true;
    const dir = s.target.clone().sub(s.pos);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 0.3) return true;
    dir.normalize();
    s.pos.addScaledVector(dir, Math.min(dist, speed * s.efficiency * dt));
    return false;
  }

  randomTarget(half) {
    return new THREE.Vector3((Math.random() * 2 - 1) * half, 0, (Math.random() * 2 - 1) * half);
  }

  updateWanderer(s, dt, half) {
    if (!s.target || this.moveToward(s, dt, 1.2)) {
      if (Math.random() < 0.02) s.target = this.randomTarget(half);
    }
  }

  updateCleaner(s, dt) {
    if (s.state === 'working') {
      s.workTimer -= dt;
      if (s.workTimer <= 0) {
        if (s.workTarget) {
          this.builder.removeLitter(s.workTarget.id);
          this.state.stats.cleanliness = Math.min(1, this.state.stats.cleanliness + 0.05);
        }
        s.state = 'idle';
        s.target = null;
        s.workTarget = null;
      }
      return;
    }
    if (!s.target) {
      let nearest = null, nd = Infinity;
      for (const l of this.state.litter) {
        const d = Math.hypot(l.x - s.pos.x, l.z - s.pos.z);
        if (d < nd) { nd = d; nearest = l; }
      }
      if (nearest) {
        s.target = new THREE.Vector3(nearest.x, 0, nearest.z);
        s.workTarget = nearest;
      } else if (Math.random() < 0.02) {
        s.target = this.randomTarget(plotSize(this.state) / 2 - 3);
      }
    }
    if (s.target && this.moveToward(s, dt, 2.2)) {
      if (s.workTarget) {
        s.state = 'working';
        s.workTimer = 1.5 / s.efficiency;
      } else {
        s.target = null;
      }
    }
  }

  updateMechanic(s, dt) {
    if (s.state === 'working') {
      s.workTimer -= dt;
      if (s.workTimer <= 0) {
        if (s.workTarget && s.workTarget.broken) {
          s.workTarget.repair();
        }
        s.state = 'idle';
        s.workTarget = null;
        s.target = null;
      }
      return;
    }
    const broken = this.state.rides.find(r => r.broken);
    if (broken) {
      if (!s.workTarget || s.workTarget !== broken) {
        s.workTarget = broken;
        s.target = new THREE.Vector3(
          broken.group.position.x + 3, 0, broken.group.position.z + 3
        );
      }
      if (this.moveToward(s, dt, 2.4)) {
        s.state = 'working';
        s.workTimer = 8 / s.efficiency;
      }
    } else {
      s.workTarget = null;
      this.updateWanderer(s, dt, plotSize(this.state) / 2 - 3);
    }
  }
}
