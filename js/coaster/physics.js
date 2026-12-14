import * as THREE from 'three';
import { SEG } from './track.js';
import { countInversions, trackLength, trackBoundsInfo } from './track.js';
import { safetyMultiplier, extraCars } from './catalog.js';
import { clamp } from '../utils.js';

const G = 9.81;
const GRAVITY_VEC = new THREE.Vector3(0, -G, 0);

export function simulate(track, type, research = { unlocked: [] }, sceneryBonus = 0) {
  const n = track.samples.length;
  const speeds = new Float32Array(n);
  const vertG = new Float32Array(n);
  const latG = new Float32Array(n);
  if (n < 10) return { valid: false, reason: 'Track trop courte', speeds, vertG, latG, stats: null };

  const liftSpeed = type.liftSpeed > 0 ? type.liftSpeed : 0;
  const launchAccel = type.launchAccel || 0;
  const launchTarget = type.launchTarget || 0;
  const brakeDecel = research.unlocked.includes('safety2') ? 8 : 6.5;
  const kAir = 0.00035;

  let v = 3.0;
  let valley = -1;
  let liftCount = 0, launchCount = 0, brakeCount = 0, stationCount = 0;
  let maxSpeed = 0, maxPosG = 0, maxNegG = 0, maxLatG = 0;
  let airtime = 0, strongAirtime = 0;
  const h = new Float32Array(n);
  for (let i = 0; i < n; i++) h[i] = track.samples[i].p.y;

  for (let i = 0; i < n; i++) {
    const s = track.samples[i];
    if (s.station) stationCount++;
    if (s.lift) liftCount++;
    if (s.brake) brakeCount++;
    if (s.launch) launchCount++;

    if (i > 0) {
      const dh = h[i - 1] - h[i];
      const ds = SEG;
      if (s.lift && liftSpeed > 0) {
        v = v < liftSpeed ? liftSpeed : v;
      } else if (s.launch && launchAccel > 0) {
        const dt = ds / Math.max(v, 2);
        v = Math.min(launchTarget, v + launchAccel * dt);
      } else if (s.brake) {
        const dt = ds / Math.max(v, 2);
        v = Math.max(4, v - brakeDecel * dt);
      } else {
        const dhEff = (track.samples[i - 1].lift && liftSpeed > 0 && dh < -0.4) ? -0.4 : dh;
        const df = new THREE.Vector3().subVectors(track.samples[i].f, track.samples[i - 1].f);
        df.y = 0;
        const kH = df.length() / ds;
        const aLat = v * v * kH;
        const excess = Math.max(0, aLat - 14.7);
        let v2 = v * v + 2 * G * dhEff - type.friction * G * ds - kAir * v * v * ds - 2 * 0.05 * excess * ds;
        v2 = Math.max(0, v2);
        v = Math.sqrt(v2);
      }
    }
    speeds[i] = v;
    if (v > maxSpeed) maxSpeed = v;
    if (!s.lift && !s.launch && !s.brake && !s.station && v < 1.2 && i < n - 6 && h[i] > h[0] - 0.5) {
      valley = i;
    }
  }

  for (let i = 1; i < n; i++) {
    const s = track.samples[i];
    const f0 = track.samples[i - 1].f;
    const kappa = new THREE.Vector3().subVectors(s.f, f0).divideScalar(SEG);
    const aVec = kappa.multiplyScalar(speeds[i] * speeds[i]);
    const felt = new THREE.Vector3().subVectors(aVec, GRAVITY_VEC);
    const vg = felt.dot(s.u) / G;
    const right = new THREE.Vector3().crossVectors(s.f, s.u).normalize();
    const lg = Math.abs(felt.dot(right)) / G;
    vertG[i] = vg;
    latG[i] = lg;
    if (!s.station) {
      if (vg > maxPosG) maxPosG = vg;
      if (vg < maxNegG) maxNegG = vg;
      if (lg > maxLatG) maxLatG = lg;
      if (Math.abs(vg) < 0.25 && i > 4 && i < n - 4) airtime += SEG / Math.max(speeds[i], 2);
      if (vg < -0.4) strongAirtime += SEG / Math.max(speeds[i], 2);
    }
  }

  let duration = 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    duration += SEG / Math.max(speeds[i], 1.5);
    sum += speeds[i];
  }
  const avgSpeed = sum / n;
  const len = trackLength(track);
  const bounds = trackBoundsInfo(track);
  const drop = bounds.maxY - bounds.minY;
  const inversions = countInversions(track);
  const drops = track.pieces.filter(p => ['down15', 'down35', 'dive', 'vdrop'].includes(p.id)).length;
  const helixes = track.pieces.filter(p => p.id === 'helix').length;
  const kmh = maxSpeed * 3.6;

  const problems = [];
  if (valley >= 0) problems.push(`Rail bloqué (vallée) au mètre ${Math.round(valley * SEG)} : pas assez de vitesse, ajoute un lift ou rallonge la descente.`);
  if (bounds.minY < 0.2) problems.push('Le rail passe sous le sol : ajoute un lift ou réduis la descente.');
  if (stationCount < 1) problems.push('Il faut au moins une gare.');
  if (liftCount === 0 && launchCount === 0 && type.liftSpeed > 0) problems.push('Ajoute un lift chain ou un lancement pour prendre de la hauteur.');
  if (brakeCount === 0) problems.push('Ajoute une zone de frein avant la fin du parcours.');
  if (drop > type.maxDrop + 0.05) problems.push(`Descente de ${Math.round(drop)} m : maximum ${type.maxDrop} m pour ce modèle.`);
  if (bounds.maxY > type.maxHeight + 0.05) problems.push(`Hauteur ${Math.round(bounds.maxY)} m : maximum ${type.maxHeight} m.`);
  if (inversions > type.maxInversions) problems.push(`${inversions} inversions : maximum ${type.maxInversions}.`);
  if (kmh > type.maxSpeed + 0.3) problems.push(`Vitesse max ${Math.round(kmh)} km/h : maximum ${type.maxSpeed} km/h pour ce modèle.`);
  if (maxPosG > 6) problems.push('Forces G trop élevées (plus de 6 g positif).');
  if (maxNegG < -2.6) problems.push('Airtime dangereux (moins de -2.6 g).');
  if (maxLatG > 2.8) problems.push('Forces latérales trop fortes : banking recommandé.');

  const valid = problems.length === 0;

  let safety = 9;
  if (!valid) safety = Math.max(0, safety - problems.length * 1.2);
  if (maxPosG > 5) safety -= 1;
  if (maxLatG > 2.2) safety -= 0.8;
  if (kmh > type.maxSpeed * 0.95) safety -= 0.8;
  safety = clamp(safety * safetyMultiplier(research), 0, 10);

  let excitement = 1.2 + kmh / 28 + inversions * 0.35 + drops * 0.25 + helixes * 0.2
    + clamp(airtime, 0, 6) * 0.35 + drop / 25 + (type.airtimeBonus || 0) + sceneryBonus;
  if (maxPosG > 5.5 || maxNegG < -1.8 || maxLatG > 2.5) excitement -= 1.2;
  excitement = clamp(excitement, 0, 10);

  let intensity = clamp(0.6 + maxPosG * 0.55 + maxLatG * 0.6 + kmh / 45 + inversions * 0.3 + clamp(-maxNegG, 0, 2) * 0.3, 0, 10);
  let nausea = clamp(maxLatG * 1.7 + inversions * 0.32 + helixes * 0.35 + clamp(-maxNegG, 0, 2) * 0.5, 0, 10);

  if (intensity > type.intensityCap) {
    const over = intensity - type.intensityCap;
    excitement -= over * 0.8;
    nausea += over * 0.5;
    excitement = clamp(excitement, 0, 10);
    nausea = clamp(nausea, 0, 10);
  }

  const cars = track.cars;
  const seats = cars * type.seatsPerCar;
  const stationTime = 10;
  const cycle = duration + stationTime + 4;
  const capacity = Math.round(seats * track.trains * 3600 / cycle);

  const cost = Math.round(type.baseCost + len * type.costPerMeter + inversions * 1800
    + (bounds.maxY > 30 ? (bounds.maxY - 30) * 400 : 0));

  const stats = {
    valid, problems,
    maxSpeed: kmh, avgSpeed: avgSpeed * 3.6, duration,
    maxPosG, maxNegG, maxLatG,
    excitement, intensity, nausea, safety,
    capacity, cycle,
    length: len, height: bounds.maxY, drop,
    inversions, airtime,
    cost, valley,
    trains: track.trains, cars, seats,
  };
  return { valid, reason: valid ? '' : problems[0], speeds, vertG, latG, stats };
}

export function rateLabel(v) {
  if (v < 2) return { txt: 'Très bas', cls: 'ko' };
  if (v < 4) return { txt: 'Bas', cls: 'ko' };
  if (v < 6) return { txt: 'Moyen', cls: 'warn' };
  if (v < 7.5) return { txt: 'Haut', cls: 'ok' };
  if (v < 9) return { txt: 'Très haut', cls: 'ok' };
  return { txt: 'Extrême', cls: 'ok' };
}

export function speedAt(sim, dist, total) {
  const n = sim.speeds.length;
  const d = ((dist % total) + total) % total;
  const idx = Math.min(n - 1, Math.floor(d / SEG));
  return sim.speeds[idx];
}
