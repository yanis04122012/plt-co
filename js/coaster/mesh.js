import * as THREE from 'three';
import { SEG } from './track.js';

function railOffset(sample, side, upOffset = 0) {
  const right = new THREE.Vector3().crossVectors(sample.f, sample.u).normalize();
  return sample.p.clone().addScaledVector(right, side).addScaledVector(sample.u, upOffset);
}

export function buildTrackMesh(track, type, ghost = false) {
  const group = new THREE.Group();
  const n = track.samples.length;
  if (n < 2) return group;

  const railColor = new THREE.Color(track.colors.rail);
  const matOpts = { color: railColor, metalness: 0.7, roughness: 0.35 };
  if (ghost) { matOpts.transparent = true; matOpts.opacity = 0.45; }
  const railMat = new THREE.MeshStandardMaterial(matOpts);

  const isWood = type.id === 'wood' || type.id === 'hybrid';
  const railGap = 0.55;
  const railRadius = isWood ? 0.13 : 0.09;

  for (const side of [-railGap, railGap]) {
    const pts = track.samples.map(s => railOffset(s, side));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
    const geo = new THREE.TubeGeometry(curve, Math.max(32, Math.floor(n * 2)), railRadius, 6, false);
    group.add(new THREE.Mesh(geo, railMat));
  }

  const spineMat = new THREE.MeshStandardMaterial({ color: ghost ? railColor : 0x39404e, metalness: 0.4, roughness: 0.6, transparent: ghost, opacity: ghost ? 0.4 : 1 });
  if (isWood) {
    const pts = track.samples.map(s => railOffset(s, 0, isWood ? -0.35 : -0.25));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
    const geo = new THREE.TubeGeometry(curve, Math.max(32, Math.floor(n * 1.5)), 0.22, 6, false);
    group.add(new THREE.Mesh(geo, spineMat));
  }

  const tieMat = new THREE.MeshStandardMaterial({ color: ghost ? 0x666666 : 0x2e3340, transparent: ghost, opacity: ghost ? 0.4 : 1 });
  const tieGeo = isWood ? new THREE.BoxGeometry(1.7, 0.12, 0.5) : new THREE.BoxGeometry(1.5, 0.1, 0.4);
  const tieCount = Math.floor(n / 2);
  const ties = new THREE.InstancedMesh(tieGeo, tieMat, Math.max(1, tieCount));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const upRef = new THREE.Vector3(0, 1, 0);
  let tieIdx = 0;
  for (let i = 0; i < n - 1 && tieIdx < tieCount; i += 2) {
    const s = track.samples[i];
    q.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), s.f.clone().negate(), s.u));
    m.compose(railOffset(s, 0, -0.16), q, new THREE.Vector3(1, 1, 1));
    ties.setMatrixAt(tieIdx++, m);
  }
  ties.count = tieIdx;
  group.add(ties);

  const supportMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(track.colors.support), metalness: 0.3, roughness: 0.7, transparent: ghost, opacity: ghost ? 0.3 : 1 });
  const supportGeos = [];
  const supports = [];
  for (let i = 4; i < n - 4; i += 4) {
    const s = track.samples[i];
    if (s.u.y < 0.6) continue;
    if (s.p.y < 1.5) continue;
    const groundY = 0;
    const hgt = s.p.y - 0.3 - groundY;
    if (hgt < 1) continue;
    supports.push({ x: s.p.x, z: s.p.z, h: hgt });
  }
  if (supports.length > 0) {
    const maxH = Math.max(...supports.map(s => s.h));
    const cyl = new THREE.CylinderGeometry(0.18, 0.28, 1, 6);
    cyl.translate(0, 0.5, 0);
    const sup = new THREE.InstancedMesh(cyl, supportMat, supports.length);
    supports.forEach((s, i) => {
      m.compose(new THREE.Vector3(s.x, groundY, s.z), new THREE.Quaternion(), new THREE.Vector3(1, s.h / 1, 1).multiplyScalar(1));
      sup.setMatrixAt(i, m);
    });
    group.add(sup);
  }

  const stationSamples = track.samples.filter(s => s.station);
  if (stationSamples.length > 0 && !ghost) {
    const stMat = new THREE.MeshStandardMaterial({ color: 0x54627a, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x8c3b3b, roughness: 0.9 });
    const first = stationSamples[0];
    const last = stationSamples[stationSamples.length - 1];
    const mid = stationSamples[Math.floor(stationSamples.length / 2)];
    const len = first.p.distanceTo(last.p) + 6;
    const right = new THREE.Vector3().crossVectors(mid.f, mid.u).normalize();
    const basis = new THREE.Matrix4().makeBasis(mid.f.clone().normalize(), mid.u.clone().normalize(), right);
    const stationQuat = new THREE.Quaternion().setFromRotationMatrix(basis);
    const platform = new THREE.Mesh(new THREE.BoxGeometry(len, 0.5, 4), stMat);
    platform.position.copy(mid.p).addScaledVector(mid.u, -0.9);
    platform.quaternion.copy(stationQuat);
    group.add(platform);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(len, 0.25, 6), roofMat);
    roof.position.copy(mid.p).addScaledVector(mid.u, 3.2);
    roof.quaternion.copy(stationQuat);
    group.add(roof);
    for (const t of [-0.4, 0, 0.4]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.4, 5), stMat);
      const sp = stationSamples[Math.floor(stationSamples.length * (0.5 + t))];
      pole.position.copy(sp.p).addScaledVector(sp.u, 1.6);
      pole.quaternion.copy(stationQuat);
      group.add(pole);
    }
  }

  return group;
}

export function buildTrainMesh(track, type, colors) {
  const group = new THREE.Group();
  const carGeo = new THREE.BoxGeometry(1.3, 0.9, 2.4);
  const carMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(colors.car), metalness: 0.5, roughness: 0.4 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.9 });
  for (let c = 0; c < track.cars; c++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(carGeo, carMat);
    body.position.y = 0.35;
    car.add(body);
    for (let seat = 0; seat < type.seatsPerCar; seat++) {
      const sm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.4), seatMat);
      const col = seat % 2 === 0 ? -0.3 : 0.3;
      const row = Math.floor(seat / 2) * 0.7 - 0.3;
      sm.position.set(col, 0.75, row);
      car.add(sm);
    }
    car.position.z = -c * 2.6;
    group.add(car);
  }
  return group;
}
