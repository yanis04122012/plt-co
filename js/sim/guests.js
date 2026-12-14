import * as THREE from 'three';
import { gauss, clamp, uid } from '../utils.js';
import { CELL } from '../park/build.js';

const MAX_GUESTS = 220;

const STATE = {
  ARRIVING: 'arriving', WANDER: 'wander', TO_RIDE: 'toRide', QUEUE: 'queue',
  RIDING: 'riding', TO_FACILITY: 'toFacility', USING: 'using', RESTING: 'resting', LEAVING: 'leaving', GONE: 'gone',
};

export class GuestManager {
  constructor(scene, state, builder) {
    this.scene = scene;
    this.state = state;
    this.builder = builder;
    this.guests = [];
    this.spawnAcc = 0;
    const geo = new THREE.CapsuleGeometry(0.28, 0.7, 3, 8);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_GUESTS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = MAX_GUESTS;
    this.mesh.frustumCulled = false;
    const colors = new Float32Array(MAX_GUESTS * 3).fill(1);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    scene.add(this.mesh);
    this.dummy = new THREE.Object3D();
    this.zero = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
  }

  get entrance() {
    return this.builder.facilitiesOfType('entrance')[0] || null;
  }

  entranceCell() {
    const e = this.entrance;
    if (!e) return null;
    return this.builder.nearestPathCell(e.x, e.z);
  }

  spawn(ratePerSec, rating) {
    this.spawnAcc += ratePerSec;
    while (this.spawnAcc >= 1 && this.guests.length < MAX_GUESTS) {
      this.spawnAcc -= 1;
      this.createGuest(rating);
    }
    if (this.spawnAcc > 5) this.spawnAcc = 5;
  }

  createGuest(rating) {
    const ec = this.entranceCell();
    if (!ec) return null;
    const prefIntensity = clamp(gauss(4.5, 2.2), 0.5, 9.5);
    const g = {
      id: uid(),
      cellX: ec.x, cellZ: ec.z,
      pos: new THREE.Vector3(ec.x * CELL, 0, ec.z * CELL),
      state: STATE.ARRIVING,
      stateTimer: 0,
      path: null,
      target: null,
      field: null,
      prefIntensity,
      wealth: Math.max(8, gauss(34, 14)),
      tolerance: clamp(gauss(5, 1.8), 1, 10),
      needs: { hunger: gauss(30, 15), thirst: gauss(30, 15), bladder: gauss(15, 10), energy: gauss(85, 10), nausea: 0 },
      happiness: clamp(55 + rating * 3 + gauss(0, 8), 10, 95),
      inParkTime: 0,
      rideWait: 0,
      useTimer: 0,
      fairness: 0,
    };
    g.onBoarding = (ride) => {
      g.state = STATE.RIDING;
      g.rideWait = g.rideWait || 0;
      g.wealth -= ride.price;
      ride.incomeToday += ride.price;
      this.state.stats.incomeToday += ride.price;
    };
    g.onRideComplete = (ride) => this.handleRideComplete(g, ride);
    this.guests.push(g);
    this.state.stats.guestsToday++;
    this.state.stats.guestsTotal++;
    this.state.money += this.state.entryPrice;
    this.state.stats.incomeToday += this.state.entryPrice;
    return g;
  }

  setPathTo(g, cellX, cellZ) {
    const field = this.builder.flowField(cellX, cellZ);
    g.field = field;
    g.target = { x: cellX, z: cellZ };
    g.path = null;
  }

  pickRide(g) {
    let best = null, bestScore = 0.12;
    for (const ride of this.state.rides) {
      const score = ride.appealTo(g.prefIntensity, g.wealth);
      if (score > bestScore) { bestScore = score; best = ride; }
    }
    return best;
  }

  pickFacility(g, kinds) {
    let best = null, bestD = Infinity;
    for (const f of this.state.facilities) {
      if (!kinds.includes(f.fid)) continue;
      const d = Math.hypot(f.x - g.pos.x, f.z - g.pos.z);
      if (d < bestD) { bestD = d; best = f; }
    }
    return best;
  }

  moveToward(g, dt) {
    if (!g.field) return true;
    const cx = Math.round(g.pos.x / CELL);
    const cz = Math.round(g.pos.z / CELL);
    const tk = `${g.target.x},${g.target.z}`;
    const myKey = `${cx},${cz}`;
    if (myKey === tk) {
      g.pos.lerp(new THREE.Vector3(g.target.x * CELL, 0, g.target.z * CELL), Math.min(1, dt * 5));
      return true;
    }
    const step = this.builder.nextStepToward(cx, cz, g.field);
    if (!step) {
      const alt = this.builder.nearestPathCell(g.pos.x, g.pos.z);
      if (alt) { g.pos.lerp(new THREE.Vector3(alt.x * CELL, 0, alt.z * CELL), Math.min(1, dt * 3)); return false; }
      return false;
    }
    const dest = new THREE.Vector3(step.x * CELL, 0, step.z * CELL);
    const dir = dest.clone().sub(g.pos);
    const dist = dir.length();
    const speed = 1.7;
    if (dist < 0.08) {
      g.cellX = step.x; g.cellZ = step.z;
    } else {
      dir.normalize();
      g.pos.addScaledVector(dir, Math.min(dist, speed * dt));
    }
    return false;
  }

  update(dt, ctx) {
    const { rating, onLeave, notify } = ctx;
    for (const g of this.guests) {
      g.inParkTime += dt;
      g.needs.hunger = clamp(g.needs.hunger + dt * 0.55, 0, 100);
      g.needs.thirst = clamp(g.needs.thirst + dt * 0.7, 0, 100);
      g.needs.bladder = clamp(g.needs.bladder + dt * 0.4, 0, 100);
      g.needs.energy = clamp(g.needs.energy - dt * 0.35, 0, 100);
      g.needs.nausea = clamp(g.needs.nausea - dt * 0.5, 0, 100);

      switch (g.state) {
        case STATE.ARRIVING: {
          g.stateTimer += dt;
          if (g.stateTimer > 1.5) {
            g.state = STATE.WANDER;
            g.stateTimer = 0;
            g.wanderTarget = 10 + Math.random() * 40;
          }
          break;
        }
        case STATE.WANDER: {
          g.stateTimer += dt;
          if (this.moveToward(g, dt)) {
            g.field = null;
            if (g.stateTimer > 2) {
              g.stateTimer = 0;
              this.decide(g, notify);
            }
          }
          break;
        }
        case STATE.TO_RIDE: {
          if (!g.targetRide || g.targetRide.broken || !g.targetRide.open) {
            g.state = STATE.WANDER; g.field = null; g.targetRide = null;
            g.happiness -= 2;
            break;
          }
          if (this.moveToward(g, dt)) {
            g.state = STATE.QUEUE;
            g.targetRide.queue.push(g);
            g.field = null;
          }
          break;
        }
        case STATE.QUEUE: {
          g.rideWait += dt;
          const ride = g.targetRide;
          if (!ride || ride.broken) {
            g.state = STATE.WANDER; g.targetRide = null;
            break;
          }
          g.happiness -= dt * 0.12;
          const qIdx = ride.queue.indexOf(g);
          if (qIdx > 40 && g.rideWait > 90 && Math.random() < dt * 0.08) {
            const i = ride.queue.indexOf(g);
            if (i >= 0) ride.queue.splice(i, 1);
            g.state = STATE.WANDER;
            g.happiness -= 10;
            g.targetRide = null;
          }
          break;
        }
        case STATE.RIDING: break;
        case STATE.TO_FACILITY: {
          if (!g.targetFac) {
            g.state = STATE.WANDER; break;
          }
          if (this.moveToward(g, dt)) {
            g.state = STATE.USING;
            g.useTimer = 3 + Math.random() * 4;
          }
          break;
        }
        case STATE.USING: {
          g.useTimer -= dt;
          if (g.useTimer <= 0) {
            const f = g.targetFac;
            if (f) {
              const def = ctx.facilityDefs[f.fid];
              if (def) {
                if (def.hunger) g.needs.hunger = clamp(g.needs.hunger + def.hunger, 0, 100);
                if (def.thirst) g.needs.thirst = clamp(g.needs.thirst + def.thirst, 0, 100);
                if (def.bladder) g.needs.bladder = clamp(g.needs.bladder + def.bladder, 0, 100);
                if (def.nausea) g.needs.nausea = clamp(g.needs.nausea + def.nausea, 0, 100);
                if (def.happiness) g.happiness = clamp(g.happiness + def.happiness, 0, 100);
                if (def.income) {
                  const spend = def.income * (0.6 + g.wealth / 60);
                  this.state.money += spend;
                  this.state.stats.incomeToday += spend;
                  g.wealth -= spend * 0.3;
                }
                if ((f.fid === 'food_stand' || f.fid === 'restaurant' || f.fid === 'drink_shop')) {
                  this.maybeLitter(g);
                }
              }
            }
            g.targetFac = null;
            g.state = STATE.WANDER;
            g.stateTimer = 0;
          }
          break;
        }
        case STATE.RESTING: {
          g.useTimer -= dt;
          g.needs.energy = clamp(g.needs.energy + dt * 6, 0, 100);
          g.needs.nausea = clamp(g.needs.nausea - dt * 2, 0, 100);
          if (g.useTimer <= 0) {
            g.state = STATE.WANDER;
            g.stateTimer = 0;
          }
          break;
        }
        case STATE.LEAVING: {
          const ec = this.entranceCell();
          if (!ec) { g.state = STATE.GONE; break; }
          if (!g.field) this.setPathTo(g, ec.x, ec.z);
          if (this.moveToward(g, dt)) {
            g.state = STATE.GONE;
            if (onLeave) onLeave(g);
          }
          break;
        }
      }

      if (g.state !== STATE.LEAVING && g.state !== STATE.GONE) {
        if (g.happiness < 12 || g.inParkTime > 600 || (g.wealth < 4 && g.needs.hunger > 80)) {
          g.state = STATE.LEAVING;
          g.field = null;
        }
      }
    }

    this.guests = this.guests.filter(g => g.state !== STATE.GONE);
    this.render();
  }

  decide(g, notify) {
    if (g.needs.bladder > 72) {
      const f = this.pickFacility(g, ['toilets']);
      if (f) { g.targetFac = f; g.state = STATE.TO_FACILITY; this.setPathTo(g, f.cx, f.cz); return; }
    }
    if (g.needs.hunger > 62 || g.needs.thirst > 65) {
      const kinds = g.needs.hunger > g.needs.thirst ? ['food_stand', 'restaurant'] : ['drink_shop', 'restaurant'];
      const f = this.pickFacility(g, kinds);
      if (f) { g.targetFac = f; g.state = STATE.TO_FACILITY; this.setPathTo(g, f.cx, f.cz); return; }
      if (g.needs.hunger > 90) { g.happiness -= 8; }
    }
    if (g.needs.energy < 22 || g.needs.nausea > 55) {
      g.state = STATE.RESTING;
      g.useTimer = 6 + Math.random() * 6;
      return;
    }
    const ride = this.pickRide(g);
    if (ride && ride.entranceCell) {
      g.targetRide = ride;
      g.rideWait = 0;
      g.state = STATE.TO_RIDE;
      this.setPathTo(g, ride.entranceCell.x, ride.entranceCell.z);
      return;
    }
    if (this.state.rides.length === 0 && g.inParkTime > 60) {
      g.state = STATE.LEAVING;
      g.field = null;
      return;
    }
    const ec = this.entranceCell();
    if (ec && Math.random() < 0.4) {
      const angle = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * 24;
      const tx = Math.round((ec.x * CELL + Math.cos(angle) * r) / CELL);
      const tz = Math.round((ec.z * CELL + Math.sin(angle) * r) / CELL);
      if (this.builder.hasPath(tx, tz)) {
        this.setPathTo(g, tx, tz);
        g.state = STATE.WANDER;
        g.stateTimer = -4;
        return;
      }
    }
    g.stateTimer = -2;
  }

  maybeLitter(g) {
    const hasBinNear = this.state.scenery.some(s => s.item === 'bin' && Math.hypot(s.x - g.pos.x, s.z - g.pos.z) < 7);
    if (!hasBinNear && Math.random() < 0.65) {
      this.builder.addLitter(g.pos.x, g.pos.z);
      this.state.stats.cleanliness = Math.max(0, this.state.stats.cleanliness - 0.02);
    } else if (hasBinNear) {
      this.state.stats.cleanliness = Math.min(1, this.state.stats.cleanliness + 0.005);
    }
  }

  handleRideComplete(g, ride) {
    const s = ride.stats;
    const fit = Math.exp(-Math.pow((s.intensity - g.prefIntensity) / 2.2, 2));
    const waitPenalty = clamp(1 - g.rideWait / 240, 0.3, 1);
    const nauseaFit = s.nausea > g.tolerance ? -0.5 : 0.15;
    const gain = (3 + s.excitement * 0.9) * (0.4 + fit * 0.9) * waitPenalty + nauseaFit * 10;
    g.happiness = clamp(g.happiness + gain, 0, 100);
    g.needs.nausea = clamp(g.needs.nausea + s.nausea * 4.5, 0, 100);
    g.needs.energy = clamp(g.needs.energy - 8, 0, 100);
    g.needs.bladder = clamp(g.needs.bladder + 6, 0, 100);
    g.wealth -= ride.price;
    g.state = STATE.WANDER;
    g.stateTimer = 0;
    g.field = null;
    g.targetRide = null;
    if (s.excitement > 7 && fit > 0.5 && Math.random() < 0.25) {
      g.happiness = clamp(g.happiness + 4, 0, 100);
    }
  }

  render() {
    const colorAttr = this.mesh.instanceColor;
    for (let i = 0; i < MAX_GUESTS; i++) {
      const g = this.guests[i];
      if (!g || g.state === STATE.RIDING || g.state === STATE.GONE) {
        this.mesh.setMatrixAt(i, this.zero);
        continue;
      }
      this.dummy.position.set(g.pos.x, 0.85, g.pos.z);
      this.dummy.rotation.y = Math.atan2(g.pos.x - (g.lastX ?? g.pos.x - 0.01), g.pos.z - (g.lastZ ?? g.pos.z)) + Math.PI;
      g.lastX = g.pos.x; g.lastZ = g.pos.z;
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      const h = g.happiness / 100;
      const r = 1 - h * 0.75;
      const b = 0.25 + h * 0.3;
      colorAttr.setXYZ(i, r, 0.35 + h * 0.45, b);
    }
    this.mesh.count = MAX_GUESTS;
    this.mesh.instanceMatrix.needsUpdate = true;
    colorAttr.needsUpdate = true;
  }

  averageHappiness() {
    if (this.guests.length === 0) return 0.6;
    return this.guests.reduce((s, g) => s + g.happiness, 0) / this.guests.length / 100;
  }

  onLeave(g) {
    if (g.happiness > 60) {
      this.state.stats.cleanliness = Math.min(1, this.state.stats.cleanliness + 0.01);
    }
  }
}
