import * as THREE from 'three';
import { createTrack, addPiece, cursorAtEnd } from '../js/coaster/track.js';
import { autoCloseTrack } from '../js/coaster/autoclose.js';
import { simulate } from '../js/coaster/physics.js';
import { TYPE_BY_ID } from '../js/coaster/catalog.js';

function report(name, typeId, pieces) {
  const type = TYPE_BY_ID[typeId];
  const track = createTrack(type, new THREE.Vector3(0, 1.2, 0), 0);
  let cursor = cursorAtEnd(track);
  for (const p of pieces) {
    addPiece(track, cursor, p, type, {});
    cursor = cursorAtEnd(track);
  }
  autoCloseTrack(track, type);
  const sim = simulate(track, type, { unlocked: [] }, 0.3);
  const s = sim.stats;
  const yMin = Math.min(...track.samples.map(x => x.p.y));
  console.log(`${name.padEnd(18)} valid=${s.valid ? 'OK' : 'NO'} len=${Math.round(s.length)} max=${s.maxSpeed.toFixed(0)}km/h dur=${s.duration.toFixed(1)}s G+${s.maxPosG.toFixed(1)} G-${s.maxNegG.toFixed(1)} Gl${s.maxLatG.toFixed(1)} exc=${s.excitement.toFixed(1)} int=${s.intensity.toFixed(1)} nau=${s.nausea.toFixed(1)} saf=${s.safety.toFixed(1)} cap=${s.capacity} yMin=${yMin.toFixed(1)} yMax=${s.height.toFixed(1)} cout=${s.cost}`);
  if (!s.valid) console.log('   ', s.problems.join(' | '));
}

report('Family douce', 'family', ['lift', 'down15', 'level', 'turnl', 'straight', 'turnr']);
report('Steel classique', 'steel', ['lift', 'lift', 'down35', 'level', 'turnl', 'straight', 'turnr']);
report('Steel loop', 'steel', ['lift', 'lift', 'down35', 'straight', 'level', 'loop', 'turnl']);
report('Wood puissant', 'wood', ['lift', 'lift', 'down35', 'down35', 'level', 'bankl', 'straight', 'turnr']);
report('Hyper vitesse', 'hyper', ['lift', 'lift', 'lift', 'down35', 'level', 'bankl', 'straight', 'bankr']);
report('Launched', 'launched', ['launch', 'up15', 'up15', 'down15', 'down15', 'level', 'brake', 'turnl', 'straight', 'turnr']);
report('Vertical drop', 'vertical', ['lift', 'lift', 'lift', 'level', 'vdrop', 'level', 'turnl', 'straight']);
report('Extreme complet', 'extreme', ['lift', 'lift', 'lift', 'down35', 'straight', 'straight', 'level', 'loop', 'corkr', 'brake', 'turnl']);
