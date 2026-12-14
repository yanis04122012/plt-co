export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export function fmtMoney(v) {
  const n = Math.round(v);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1e9) return sign + (abs / 1e9).toFixed(2) + ' Mds€';
  if (abs >= 1e6) return sign + (abs / 1e6).toFixed(2) + ' M€';
  return sign + abs.toLocaleString('fr-FR') + ' €';
}

export function fmtDur(s) {
  return s.toFixed(1) + ' s';
}

export const MONTHS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];

export function fmtDate(day) {
  day = Math.floor(day);
  const y = Math.floor(day / 336) + 1;
  const dpy = day % 336;
  const m = Math.floor(dpy / 28);
  const d = dpy % 28 + 1;
  return `${d} ${MONTHS[m]} An ${y}`;
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function choice(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function gauss(mean = 0, sd = 1) {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

export function hexToThree(h) {
  return new THREE_Color(h);
}

import * as THREE from 'three';
function THREE_Color(h) { return new THREE.Color(h); }
