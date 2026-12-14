import * as THREE from 'three';
import { SEG } from '../coaster/track.js';
import { buildTrackMesh, buildTrainMesh } from '../coaster/mesh.js';
import { speedAt } from '../coaster/physics.js';
import { gauss, uid } from '../utils.js';

export class Ride {
  constructor(track, type, sim, research) {
    this.id = uid();
    this.name = track.name || type.name;
    this.type = type;
    this.track = track;
    this.sim = sim;
    this.stats = sim.stats;
    this.open = false;
    this.testMode = false;
    this.broken = false;
    this.breakdownProgress = 0;
    this.reliability = 0.85;
    this.price = 0;
    this.incomeToday = 0;
    this.ridersToday = 0;
    this.totalRiders = 0;
    this.queue = [];
    this.queueHappinessPenalty = 0;
    this.entranceCell = null;
    this.group = new THREE.Group();
    this.trackMesh = buildTrackMesh(track, type, false);
    this.group.add(this.trackMesh);
    this.totalLen = track.samples.length * SEG;
    this.dispatchInterval = Math.max(this.stats.cycle / track.trains, 10);
    this.trains = [];
    const cars = track.cars + (research.unlocked.includes('trains2') ? 2 : 0);
    this.cars = cars;
    this.seatsPerTrain = cars * type.seatsPerCar;
    for (let i = 0; i < track.trains; i++) {
      const mesh = buildTrainMesh(track, type, track.colors);
      mesh.visible = false;
      this.group.add(mesh);
      this.trains.push({
        mesh, dist: -i * (this.totalLen / track.trains), v: 0,
        state: 'station', wait: i * this.dispatchInterval * 0.4,
        riders: [], seatAvail: this.seatsPerTrain,
      });
    }
    this.group.userData.ride = this;
  }

  setPosition(origin, yaw) {
    this.group.position.copy(origin);
    this.group.rotation.y = yaw;
  }

  findEntrance(parkBuilder) {
    const cell = parkBuilder.nearestPathCell(this.group.position.x, this.group.position.z);
    this.entranceCell = cell;
    return cell;
  }

  queueTime() {
    return this.queue.length / Math.max(this.seatsPerTrain, 1) * this.dispatchInterval;
  }

  appealTo(prefIntensity, wealth, excitementBias = 0) {
    if (!this.open || this.broken) return 0;
    const s = this.stats;
    const fit = Math.exp(-Math.pow((s.intensity - prefIntensity) / 2.6, 2));
    const priceFit = this.price <= 0 ? 1 : Math.exp(-Math.pow(this.price / (wealth * 0.14 + 2), 2));
    const quality = s.excitement / 10;
    const waitPenalty = 1 / (1 + this.queue.length / 30);
    return fit * priceFit * (0.4 + quality) * waitPenalty * (1 + excitementBias);
  }

  update(dt, ctx) {
    const { onRideComplete, onGuestAbandons } = ctx;
    if (this.broken) {
      this.breakdownProgress += dt;
      return;
    }
    for (const t of this.trains) {
      if (t.state === 'station') {
        t.wait -= dt;
        const boarding = Math.min(t.seatAvail, this.queue.length);
        if (boarding > 0) {
          for (let i = 0; i < boarding; i++) {
            const g = this.queue.shift();
            t.riders.push(g);
            if (g && g.onBoarding) g.onBoarding(this);
          }
          t.seatAvail -= boarding;
        }
        if (t.wait <= 0 && t.seatAvail < this.seatsPerTrain) {
          t.state = 'running';
          t.mesh.visible = true;
          t.dist = 0;
          t.v = 3;
        } else if (t.wait <= -30) {
          t.wait = this.dispatchInterval * 0.3;
        }
      } else if (t.state === 'running') {
        const target = speedAt(this.sim, t.dist, this.totalLen);
        const accel = target > t.v ? 6 : 14;
        t.v += THREE.MathUtils.clamp(target - t.v, -accel * dt, accel * dt);
        t.dist += t.v * dt;
        if (t.dist >= this.totalLen) {
          t.state = 'station';
          t.dist = 0;
          t.v = 0;
          t.wait = this.dispatchInterval;
          const n = t.riders.length;
          if (n > 0) {
            this.ridersToday += n;
            this.totalRiders += n;
            for (const g of t.riders) {
              if (g && g.onRideComplete) g.onRideComplete(this);
            }
            t.riders = [];
          }
          t.seatAvail = this.seatsPerTrain;
          t.mesh.visible = false;
        }
        this.placeTrain(t);
      }
    }
    while (this.queue.length > 60) {
      const g = this.queue.pop();
      if (g && onGuestAbandons) onGuestAbandons(g, this);
    }
  }

  placeTrain(t) {
    const n = this.track.samples.length;
    const d = THREE.MathUtils.clamp(t.dist, 0, this.totalLen - 0.01);
    const idx = Math.min(n - 1, Math.floor(d / SEG));
    const frac = (d - idx * SEG) / SEG;
    const s0 = this.track.samples[idx];
    const s1 = this.track.samples[Math.min(n - 1, idx + 1)];
    t.mesh.position.lerpVectors(s0.p, s1.p, frac);
    const f = new THREE.Vector3().lerpVectors(s0.f, s1.f, frac).normalize();
    const u = new THREE.Vector3().lerpVectors(s0.u, s1.u, frac).normalize();
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), f.clone().negate(), u);
    t.mesh.quaternion.setFromRotationMatrix(m);
  }

  triggerBreakdown() {
    if (this.broken) return;
    this.broken = true;
    this.breakdownProgress = 0;
    for (const g of this.queue) {
      g.state = 'wander';
    }
    this.queue = [];
  }

  repair() {
    this.broken = false;
    this.reliability = Math.min(0.98, this.reliability + 0.02);
    for (const t of this.trains) {
      t.state = 'station';
      t.wait = 5;
      t.mesh.visible = false;
    }
  }

  dispose(scene) {
    scene.remove(this.group);
  }
}

export function dailyBreakdownCheck(ride, random = Math.random) {
  const maintenanceFactor = ride.type.maintenanceFactor || 1;
  const chance = (1 - ride.reliability) * 0.25 * maintenanceFactor;
  return random() < chance * (1 / 28);
}
