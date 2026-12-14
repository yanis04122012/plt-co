import * as THREE from 'three';
import { createTrack, addPiece, undoPiece, cursorAtEnd, trackLength } from '../js/coaster/track.js';
import { simulate } from '../js/coaster/physics.js';
import { TYPE_BY_ID } from '../js/coaster/catalog.js';

function buildTest(typeId, pieces) {
  const type = TYPE_BY_ID[typeId];
  const origin = new THREE.Vector3(0, 1.2, 0);
  const track = createTrack(type, origin, 0);
  let cursor = cursorAtEnd(track);
  for (const p of pieces) {
    addPiece(track, cursor, p, type, {});
    cursor = cursorAtEnd(track);
  }
  return { track, type };
}

function report(name, typeId, pieces) {
  const { track, type } = buildTest(typeId, pieces);
  const sim = simulate(track, type, { unlocked: [] }, 0);
  const s = sim.stats;
  console.log(`\n=== ${name} (${typeId}) ===`);
  console.log(`len=${Math.round(trackLength(track))}m pieces=${track.pieces.length} samples=${track.samples.length}`);
  if (!s) { console.log('INVALID:', sim.reason); return; }
  console.log(`valid=${s.valid} maxSpeed=${s.maxSpeed.toFixed(0)}km/h avg=${s.avgSpeed.toFixed(0)} duration=${s.duration.toFixed(1)}s`);
  console.log(`G+ =${s.maxPosG.toFixed(2)} G-=${s.maxNegG.toFixed(2)} Glat=${s.maxLatG.toFixed(2)}`);
  console.log(`excitement=${s.excitement.toFixed(2)} intensity=${s.intensity.toFixed(2)} nausea=${s.nausea.toFixed(2)} safety=${s.safety.toFixed(2)}`);
  console.log(`height=${s.height.toFixed(1)}m drop=${s.drop.toFixed(1)}m capacity=${s.capacity}/h cost=${s.cost}`);
  if (!s.valid) console.log('problems:', s.problems);
  const ys = track.samples.map(s => s.p.y);
  console.log(`yMin=${Math.min(...ys).toFixed(2)} yMax=${Math.max(...ys).toFixed(2)}`);
}

report('Family simple', 'family', ['lift', 'down35', 'turnl', 'straight', 'brake']);
report('Steel loop', 'steel', ['lift', 'down35', 'down35', 'loop', 'turnr', 'brake']);
report('Steel invalid (no lift)', 'steel', ['down35', 'turnl', 'brake']);
report('Hyper big', 'hyper', ['lift', 'lift', 'lift', 'down35', 'down35', 'dive', 'turnr', 'bankr', 'brake']);

const { track, type } = buildTest('steel', ['lift', 'down35', 'loop', 'corkr', 'helix', 'brake']);
const sim1 = simulate(track, type, { unlocked: [] }, 0);
undoPiece(track);
const sim2 = simulate(track, type, { unlocked: [] }, 0);
console.log('\nundo works:', track.pieces.length === 5, 'len before/after:', sim1.stats.length, sim2.stats.length);

const { track: tk3 } = buildTest('steel', ['lift', 'down35', 'brake']);
const sim3 = simulate(tk3, TYPE_BY_ID.steel, { unlocked: [] }, 0);
console.log('short coaster valid:', sim3.stats.valid);

const { track: tk4, type: ty4 } = buildTest('family', ['lift', 'down15', 'brake']);
const sim4 = simulate(tk4, ty4, { unlocked: ['safety1', 'safety2'] }, 0);
console.log('family with safety research valid:', sim4.stats.valid, 'safety:', sim4.stats.safety.toFixed(1));
