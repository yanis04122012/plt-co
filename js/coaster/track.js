import * as THREE from 'three';

export const SEG = 2;

export class FrameCursor {
  constructor(pos, forward, up) {
    this.p = pos.clone();
    this.f = forward.clone().normalize();
    this.u = up.clone().normalize();
  }
  get right() {
    return new THREE.Vector3().crossVectors(this.f, this.u).normalize();
  }
  advance(dist) {
    this.p.addScaledVector(this.f, dist);
  }
  pitch(angleRad) {
    const axis = this.right;
    this.f.applyAxisAngle(axis, angleRad).normalize();
    this.u.applyAxisAngle(axis, angleRad).normalize();
  }
  yaw(angleRad) {
    const axis = this.u;
    this.f.applyAxisAngle(axis, angleRad).normalize();
  }
  yawWorld(angleRad) {
    this.f.applyAxisAngle(new THREE.Vector3(0, 1, 0), angleRad).normalize();
    const dot = this.u.dot(this.f);
    this.u.addScaledVector(this.f, -dot).normalize();
  }
  roll(angleRad) {
    const axis = this.f;
    this.u.applyAxisAngle(axis, angleRad).normalize();
  }
  copy() {
    const c = new FrameCursor(this.p, this.f, this.u);
    return c;
  }
}

export function groundFrame(yaw = 0) {
  const f = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  return new FrameCursor(new THREE.Vector3(0, 0.8, 0), f, new THREE.Vector3(0, 1, 0));
}

function pushSample(track, cursor, flags = {}) {
  track.samples.push({
    p: cursor.p.clone(),
    f: cursor.f.clone(),
    u: cursor.u.clone(),
    lift: !!flags.lift,
    brake: !!flags.brake,
    launch: !!flags.launch,
    station: !!flags.station,
  });
}

function runSegments(track, cursor, n, flags) {
  for (let i = 0; i < n; i++) {
    pushSample(track, cursor, flags);
    cursor.advance(SEG);
  }
}

function pitchTo(track, cursor, fromPitch, targetPitch, len, flags, transLen) {
  const n = Math.max(2, Math.round(len / SEG));
  const tn = Math.min(n, Math.max(2, Math.round(transLen / SEG)));
  const step = (targetPitch - fromPitch) / tn;
  for (let i = 0; i < n; i++) {
    pushSample(track, cursor, flags);
    if (i < tn) cursor.pitch(step * Math.PI / 360);
    cursor.advance(SEG);
    if (i < tn) cursor.pitch(step * Math.PI / 360);
  }
}

function crestRadius(fromPitch, targetPitch, y, vHint = 0) {
  const delta = targetPitch - fromPitch;
  const crossing = fromPitch > 0 && targetPitch < 0;
  if (delta > 0) {
    let R = 10;
    if (vHint > 0) R = Math.max(R, Math.min(60, vHint * vHint / (3.2 * 9.81)));
    return Math.max(8, Math.min(R, Math.max(8, y - 0.6)));
  }
  let R = Math.max(9, Math.min(30, vHint * vHint / (2.6 * 9.81)));
  if (targetPitch <= -55) R = Math.min(R, 12);
  return R;
}

function pitchPiece(fromPitch, targetPitch, baseLen, flags, y, vHint = 0) {
  const rad = Math.abs(targetPitch - fromPitch) * Math.PI / 180;
  let R = crestRadius(fromPitch, targetPitch, y, vHint);
  let trans = Math.max(6, rad * R);
  if (fromPitch > 5 && targetPitch < fromPitch && vHint < 10) {
    R = Math.min(R, 6);
    trans = Math.max(4, rad * R);
  }
  const len = Math.max(baseLen, trans + 2);
  return { len, trans };
}

function currentPitch(cursor) {
  return Math.asin(THREE.MathUtils.clamp(cursor.f.y, -1, 1)) * 180 / Math.PI;
}

export const PIECE_DEFS = [
  { id: 'station', name: 'Gare', icon: '🏗', len: 20, desc: 'Embarquement' },
  { id: 'lift', name: 'Lift chain', icon: '⛓', desc: 'Montée mécanique' },
  { id: 'straight', name: 'Ligne droite', icon: '➡', len: 12, desc: '' },
  { id: 'level', name: 'Remise à plat', icon: '↔', desc: 'Pitch → 0°' },
  { id: 'up15', name: 'Montée douce', icon: '↗', desc: '+15°' },
  { id: 'up35', name: 'Montée forte', icon: '⬆', desc: '+35°' },
  { id: 'down15', name: 'Descente douce', icon: '↘', desc: '→ -15°' },
  { id: 'down35', name: 'Descente forte', icon: '⬇', desc: '→ -35°' },
  { id: 'dive', name: 'Piqué', icon: '📉', desc: '→ -60°' },
  { id: 'vdrop', name: 'Chute verticale', icon: '🪂', desc: '→ -90°' },
  { id: 'turnl', name: 'Virage gauche', icon: '⬅', desc: 'R=22' },
  { id: 'turnr', name: 'Virage droite', icon: '➡', desc: 'R=22' },
  { id: 'bankl', name: 'Virage incliné G', icon: '⟲', desc: 'R=20, 40°' },
  { id: 'bankr', name: 'Virage incliné D', icon: '⟳', desc: 'R=20, 40°' },
  { id: 'helix', name: 'Spirale', icon: '🌀', desc: '360° R=9' },
  { id: 'loop', name: 'Looping', icon: '⭕', desc: 'Vertical' },
  { id: 'corkl', name: 'Vrille gauche', icon: '🍷', desc: '360°' },
  { id: 'corkr', name: 'Vrille droite', icon: '🍸', desc: '360°' },
  { id: 'brake', name: 'Zone de frein', icon: '🛑', desc: 'Ralentit' },
  { id: 'launch', name: 'Lancement', icon: '🚀', desc: 'Accélération' },
];

export function createTrack(type, origin, yaw) {
  const cursor = groundFrame(yaw);
  cursor.p.copy(origin);
  const track = {
    type: type.id,
    samples: [],
    pieces: [],
    colors: { rail: type.color, tie: '#444a55', support: '#8a92a5', car: type.color },
    trains: 2,
    cars: Math.min(4, type.maxCars),
    name: 'Nouveau coaster',
    origin: origin.clone(),
    yaw,
  };
  addPiece(track, cursor, 'station', type, {});
  return track;
}

export function cursorAtEnd(track) {
  if (track.cursor) return new FrameCursor(track.cursor.p, track.cursor.f, track.cursor.u);
  const last = track.samples[track.samples.length - 1];
  return new FrameCursor(last.p, last.f, last.u);
}

export function addPiece(track, cursor, pieceId, type, ctx = {}) {
  const startIdx = track.samples.length;
  const startPitch = currentPitch(cursor);
  const startCursor = { p: cursor.p.clone(), f: cursor.f.clone(), u: cursor.u.clone() };
  let maxY = cursor.p.y;
  for (const s of track.samples) if (s.p.y > maxY) maxY = s.p.y;
  const vHint = type.launchAccel ? type.launchTarget : Math.sqrt(2 * 9.81 * Math.max(0, maxY - cursor.p.y) + 36);
  let name = pieceId;
  let lift = false, brake = false, launch = false, station = false;
  switch (pieceId) {
    case 'station':
      runSegments(track, cursor, 10, { station: true });
      station = true;
      name = 'Gare';
      break;
    case 'lift': {
      const target = Math.min(80, Math.max(30, startPitch));
      const { len, trans } = pitchPiece(startPitch, target, 28, { lift: true }, cursor.p.y);
      pitchTo(track, cursor, startPitch, target, len, { lift: true }, trans);
      lift = true;
      name = 'Lift chain';
      break;
    }
    case 'straight':
      runSegments(track, cursor, 6, {});
      name = 'Ligne droite';
      break;
    case 'level': {
      const { len, trans } = pitchPiece(startPitch, 0, 16, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, 0, len, {}, trans);
      name = 'Remise à plat';
      break;
    }
    case 'up15': {
      const target = Math.min(80, startPitch + 15);
      const { len, trans } = pitchPiece(startPitch, target, 16, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, target, len, {}, trans);
      name = 'Montée douce';
      break;
    }
    case 'up35': {
      const target = Math.min(80, startPitch + 35);
      const { len, trans } = pitchPiece(startPitch, target, 20, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, target, len, {}, trans);
      name = 'Montée forte';
      break;
    }
    case 'down15': {
      const target = Math.max(-80, -15);
      const { len, trans } = pitchPiece(startPitch, target, 16, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, target, len, {}, trans);
      name = 'Descente douce';
      break;
    }
    case 'down35': {
      const target = Math.max(-80, -35);
      const { len, trans } = pitchPiece(startPitch, target, 20, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, target, len, {}, trans);
      name = 'Descente forte';
      break;
    }
    case 'dive': {
      const { len, trans } = pitchPiece(startPitch, -60, 22, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, -60, len, {}, trans);
      name = 'Piqué';
      break;
    }
    case 'vdrop': {
      const { len, trans } = pitchPiece(startPitch, -90, 20, {}, cursor.p.y, vHint);
      pitchTo(track, cursor, startPitch, -90, len, {}, trans);
      name = 'Chute verticale';
      break;
    }
    case 'turnl':
      turnArc(track, cursor, 90, 22, 40);
      name = 'Virage gauche';
      break;
    case 'turnr':
      turnArc(track, cursor, -90, 22, -40);
      name = 'Virage droite';
      break;
    case 'bankl':
      turnArc(track, cursor, 90, 20, 40);
      name = 'Virage incliné G';
      break;
    case 'bankr':
      turnArc(track, cursor, -90, 20, -40);
      name = 'Virage incliné D';
      break;
    case 'helix':
      turnArc(track, cursor, 360, 9, 45, startPitch);
      name = 'Spirale';
      break;
    case 'loop':
      verticalLoop(track, cursor);
      name = 'Looping';
      break;
    case 'corkl':
      barrelRoll(track, cursor, 360, 32);
      name = 'Vrille gauche';
      break;
    case 'corkr':
      barrelRoll(track, cursor, -360, 32);
      name = 'Vrille droite';
      break;
    case 'brake':
      runSegments(track, cursor, 10, { brake: true });
      brake = true;
      name = 'Zone de frein';
      break;
    case 'launch':
      runSegments(track, cursor, 12, { launch: true });
      launch = true;
      name = 'Lancement';
      break;
    default:
      return null;
  }
  const piece = { id: pieceId, name, startIdx, endIdx: track.samples.length - 1, lift, brake, launch, station, startCursor };
  track.pieces.push(piece);
  track.cursor = cursor;
  return piece;
}

function turnArc(track, cursor, deltaDeg, radius, bankDeg, pitchTarget = null) {
  const startPitch = currentPitch(cursor);
  const arcLen = Math.abs(deltaDeg) / 180 * Math.PI * radius;
  const n = Math.max(4, Math.round(arcLen / SEG));
  const yawStep = deltaDeg / n * Math.PI / 180;
  let prevBank = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n;
    let bank = 0;
    if (bankDeg !== 0) {
      const bt = t < 0.25 ? t / 0.25 : (t > 0.75 ? (1 - t) / 0.25 : 1);
      bank = bankDeg * bt * Math.PI / 180;
    }
    pushSample(track, cursor, {});
    cursor.roll((bank - prevBank) / 2);
    cursor.yawWorld(yawStep / 2);
    cursor.advance(SEG);
    cursor.roll((bank - prevBank) / 2);
    cursor.yawWorld(yawStep / 2);
    if (pitchTarget !== null) {
      cursor.pitch((pitchTarget - startPitch) / n * Math.PI / 180);
    }
    prevBank = bank;
  }
}

function verticalLoop(track, cursor) {
  const r0 = 11, r1 = 3;
  let theta = 0;
  let guard = 0;
  while (theta < 2 * Math.PI - 1e-6 && guard++ < 200) {
    const t = theta / (2 * Math.PI);
    const R = r1 + (r0 - r1) * Math.abs(Math.cos(t * Math.PI));
    const dTheta = Math.min(SEG / R, 2 * Math.PI - theta);
    pushSample(track, cursor, {});
    cursor.pitch(dTheta / 2);
    cursor.advance(SEG);
    cursor.pitch(dTheta / 2);
    theta += dTheta;
  }
}

function barrelRoll(track, cursor, deltaDeg, len) {
  const n = Math.max(14, Math.round(len / SEG));
  const rollStep = deltaDeg * Math.PI / 180 / n;
  const waveAmp = 3.5 * Math.PI / 180 / n;
  for (let i = 0; i < n; i++) {
    pushSample(track, cursor, {});
    cursor.roll(rollStep / 2);
    cursor.pitch(waveAmp * Math.sin((i + 0.5) / n * 2 * Math.PI) / 2);
    cursor.advance(SEG);
    cursor.roll(rollStep / 2);
    cursor.pitch(waveAmp * Math.sin((i + 0.5) / n * 2 * Math.PI) / 2);
  }
}

export function undoPiece(track) {
  if (track.pieces.length <= 1) return false;
  const last = track.pieces[track.pieces.length - 1];
  track.samples.length = last.startIdx;
  track.pieces.pop();
  if (last.startCursor) {
    track.cursor = new FrameCursor(last.startCursor.p, last.startCursor.f, last.startCursor.u);
  }
  return true;
}

export function trackLength(track) {
  return track.samples.length * SEG;
}

export function trackBoundsInfo(track) {
  let minY = Infinity, maxY = -Infinity;
  for (const s of track.samples) {
    minY = Math.min(minY, s.p.y);
    maxY = Math.max(maxY, s.p.y);
  }
  return { minY, maxY };
}

export function countInversions(track) {
  return track.pieces.filter(p => p.id === 'loop' || p.id === 'corkl' || p.id === 'corkr').length;
}
