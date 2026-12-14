import * as THREE from 'three';
import { addPiece, undoPiece, cursorAtEnd } from './track.js';

export function autoCloseTrack(track, type) {
  const pitchOf = (c) => Math.asin(THREE.MathUtils.clamp(c.f.y, -1, 1)) * 180 / Math.PI;
  const tryAppend = (id) => {
    addPiece(track, cursorAtEnd(track), id, type, {});
    const piece = track.pieces[track.pieces.length - 1];
    let minY = track.cursor ? track.cursor.p.y : Infinity;
    for (let i = piece.startIdx; i <= piece.endIdx; i++) {
      minY = Math.min(minY, track.samples[i].p.y);
    }
    if (minY < 0.2) {
      undoPiece(track);
      return false;
    }
    return true;
  };
  let guard = 0;
  while (guard++ < 40) {
    const cur = cursorAtEnd(track);
    const pitch = pitchOf(cur);
    const y = cur.p.y;
    if (Math.abs(pitch) < 6 && y <= 4) break;
    let candidates;
    if (y > 6) {
      candidates = pitch > -10 ? ['down15', 'down35', 'level'] : ['level', 'up15'];
    } else if (pitch < -6) {
      candidates = ['up15', 'level'];
    } else {
      break;
    }
    let ok = false;
    for (const id of candidates) {
      if (tryAppend(id)) { ok = true; break; }
    }
    if (!ok) break;
  }
  const lastPiece = track.pieces[track.pieces.length - 1];
  if (!lastPiece || !lastPiece.brake) {
    if (!tryAppend('brake')) {
      if (tryAppend('level')) tryAppend('brake');
    }
  }
  return track;
}
