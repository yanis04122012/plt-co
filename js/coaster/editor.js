import * as THREE from 'three';
import { COASTER_TYPES, TYPE_BY_ID, isUnlocked, extraCars, maxTrains as extraTrains } from './catalog.js';
import { createTrack, addPiece, undoPiece, cursorAtEnd, trackLength, PIECE_DEFS } from './track.js';
import { simulate, rateLabel } from './physics.js';
import { buildTrackMesh } from './mesh.js';
import { autoCloseTrack } from './autoclose.js';
import { fmtMoney, fmtDur } from '../utils.js';

const COLOR_PRESETS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ec407a', '#00acc1', '#6d4c41', '#e8ecf4'];

export class CoasterEditor {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.phase = 'type';
    this.type = null;
    this.track = null;
    this.cursor = null;
    this.ghost = null;
    this.ghostPiece = null;
    this.yaw = 0;
    this.testRide = null;
    this.panel = document.getElementById('editor-panel');
    this.elType = document.getElementById('editor-type');
    this.elPieces = document.getElementById('editor-pieces');
    this.elTrain = document.getElementById('editor-train');
    this.elStats = document.getElementById('editor-stats');
    this.elActions = document.getElementById('editor-actions');
    document.getElementById('editor-close').addEventListener('click', () => this.cancel());
    this.bindHoverPreview();
  }

  bindHoverPreview() {
    this.elPieces.addEventListener('mouseover', (e) => {
      const btn = e.target.closest('[data-piece]');
      if (!btn || !this.track) return;
      this.showGhost(btn.dataset.piece);
    });
    this.elPieces.addEventListener('mouseout', (e) => {
      if (e.target.closest('[data-piece]')) this.clearGhost();
    });
    this.elPieces.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-piece]');
      if (!btn || !this.track) return;
      this.clearGhost();
      this.addPieceById(btn.dataset.piece);
    });
  }

  open() {
    this.active = true;
    this.phase = 'type';
    this.track = null;
    this.type = null;
    this.panel.classList.remove('hidden');
    this.renderTypeSelect();
    this.renderStats();
    this.renderActions();
    this.elPieces.innerHTML = '';
    this.elTrain.innerHTML = '';
  }

  close() {
    this.active = false;
    this.clearGhost();
    this.panel.classList.add('hidden');
    if (this.trackMesh) {
      this.game.world.scene.remove(this.trackMesh);
      this.trackMesh = null;
    }
    this.stopTest();
  }

  cancel() {
    if (this.phase === 'build' || this.phase === 'place') {
      if (!confirm('Abandonner ce coaster ? La construction sera perdue.')) return;
    }
    this.close();
  }

  renderTypeSelect() {
    const research = this.game.state.research;
    this.elType.innerHTML = '<div class="section-title">Type de montagnes russes</div>';
    const grid = document.createElement('div');
    grid.className = 'piece-grid';
    for (const t of COASTER_TYPES) {
      const unlocked = isUnlocked(t.id, research);
      const btn = document.createElement('button');
      btn.className = 'piece-btn';
      btn.innerHTML = `${t.icon} ${t.name}<small>${unlocked ? fmtMoney(t.baseCost) + ' + ' + fmtMoney(t.costPerMeter) + '/m' : '🔒 Recherche requise'}</small>`;
      btn.disabled = !unlocked;
      btn.title = t.desc;
      btn.addEventListener('click', () => {
        this.type = t;
        this.phase = 'place';
        this.elType.innerHTML = `<div class="card"><h4>${t.icon} ${t.name}</h4><div class="sub">${t.desc}</div>
          <div class="sub">Hauteur max ${t.maxHeight} m · Vitesse max ${t.maxSpeed} km/h · Inversions max ${t.maxInversions}</div></div>
          <div class="sub" style="margin:6px 0">Clique sur le terrain pour placer la gare. R pour faire pivoter.</div>`;
        this.renderActions();
      });
      grid.appendChild(btn);
    }
    this.elType.appendChild(grid);
  }

  handleGroundClick(point) {
    if (!this.active || this.phase !== 'place' || !this.type) return false;
    if (Math.abs(point.x) > 130 || Math.abs(point.z) > 130) {
      this.game.toast('Trop loin du centre du parc', 'err');
      return true;
    }
    this.startBuild(point);
    return true;
  }

  startBuild(point) {
    const origin = new THREE.Vector3(point.x, 1.2, point.z);
    this.track = createTrack(this.type, origin, this.yaw);
    this.cursor = cursorAtEnd(this.track);
    this.phase = 'build';
    this.rebuildMesh();
    this.renderPieces();
    this.renderTrainConfig();
    this.renderStats();
    this.renderActions();
    this.game.world.controls.target.copy(origin);
  }

  rotate() {
    this.yaw += Math.PI / 8;
    if (this.phase === 'build' && this.track) {
      this.game.toast('Rotation : appliquée à la prochaine gare', '');
    }
  }

  pieceAllowed(id) {
    const t = this.type;
    if (id === 'vdrop' && !['vertical', 'extreme', 'hyper', 'launched'].includes(t.id)) return false;
    if (id === 'launch' && !t.launchAccel) return false;
    if (id === 'lift' && t.liftSpeed <= 0) return false;
    return true;
  }

  renderPieces() {
    this.elPieces.innerHTML = '<div class="section-title">Sections (survol = aperçu)</div>';
    const grid = document.createElement('div');
    grid.className = 'piece-grid';
    for (const p of PIECE_DEFS) {
      if (!this.pieceAllowed(p.id)) continue;
      const btn = document.createElement('button');
      btn.className = 'piece-btn';
      btn.dataset.piece = p.id;
      btn.innerHTML = `${p.icon} ${p.name}<small>${p.desc || ''}</small>`;
      grid.appendChild(btn);
    }
    this.elPieces.appendChild(grid);
  }

  renderTrainConfig() {
    const t = this.type;
    const carsMax = Math.min(t.maxCars, this.track.cars + extraCars(this.game.state.research) + 2);
    this.elTrain.innerHTML = `<div class="section-title">Trains & couleurs</div>
      <div class="row"><span class="lbl">Trains (${this.track.trains}/${t.maxTrains + extraTrains(this.game.state.research)})</span>
        <span><button id="tr-minus">−</button> <button id="tr-plus">+</button></span></div>
      <div class="row"><span class="lbl">Wagons (${this.track.cars})</span>
        <span><button id="car-minus">−</button> <button id="car-plus">+</button></span></div>
      <div class="row"><span class="lbl">Couleur</span><span id="color-dots"></span></div>`;
    const dots = this.elTrain.querySelector('#color-dots');
    for (const c of COLOR_PRESETS) {
      const dot = document.createElement('span');
      dot.className = 'color-dot' + (this.track.colors.rail === c ? ' sel' : '');
      dot.style.background = c;
      dot.addEventListener('click', () => {
        this.track.colors.rail = c;
        this.track.colors.car = c;
        this.rebuildMesh();
        this.renderTrainConfig();
      });
      dots.appendChild(dot);
    }
    const maxTr = t.maxTrains + extraTrains(this.game.state.research);
    this.elTrain.querySelector('#tr-minus').addEventListener('click', () => {
      if (this.track.trains > 1) { this.track.trains--; this.rebuild(); }
    });
    this.elTrain.querySelector('#tr-plus').addEventListener('click', () => {
      if (this.track.trains < maxTr) { this.track.trains++; this.rebuild(); }
    });
    this.elTrain.querySelector('#car-minus').addEventListener('click', () => {
      if (this.track.cars > 2) { this.track.cars--; this.rebuild(); }
    });
    this.elTrain.querySelector('#car-plus').addEventListener('click', () => {
      if (this.track.cars < carsMax) { this.track.cars++; this.rebuild(); }
    });
  }

  rebuild() {
    this.rebuildMesh();
    this.renderTrainConfig();
    this.renderStats();
  }

  rebuildMesh() {
    if (this.trackMesh) this.game.world.scene.remove(this.trackMesh);
    this.trackMesh = buildTrackMesh(this.track, this.type, false);
    this.game.world.scene.add(this.trackMesh);
    this.resimulate();
  }

  resimulate() {
    const sceneryBonus = this.game.parkBuilder
      ? this.game.parkBuilder.sceneryBonusNear(this.track.origin.x, this.track.origin.z, 20, this.game.state.research.unlocked.includes('theming2'))
      : 0;
    this.sim = simulate(this.track, this.type, this.game.state.research, sceneryBonus);
    this.renderStats();
  }

  addPieceById(id) {
    if (!this.track) return;
    addPiece(this.track, this.cursor, id, this.type, {});
    this.rebuild();
  }

  autoClose() {
    if (!this.track) return;
    autoCloseTrack(this.track, this.type);
    this.cursor = cursorAtEnd(this.track);
    this.rebuild();
  }

  showGhost(pieceId) {
    if (!this.track || !this.pieceAllowed(pieceId)) return;
    this.clearGhost();
    const temp = { samples: [], pieces: [], colors: this.track.colors, cars: this.track.cars, trains: this.track.trains };
    const cursor = cursorAtEnd(this.track);
    addPiece(temp, cursor, pieceId, this.type, {});
    if (temp.samples.length === 0) return;
    this.ghostPiece = pieceId;
    this.ghost = buildTrackMesh(temp, this.type, true);
    this.game.world.scene.add(this.ghost);
  }

  clearGhost() {
    if (this.ghost) {
      this.game.world.scene.remove(this.ghost);
      this.ghost = null;
      this.ghostPiece = null;
    }
  }

  renderStats() {
    if (!this.sim || !this.sim.stats) {
      this.elStats.innerHTML = '<div class="sub">En attente de construction…</div>';
      return;
    }
    const s = this.sim.stats;
    const ex = rateLabel(s.excitement), inten = rateLabel(s.intensity), nau = rateLabel(s.nausea), saf = rateLabel(s.safety);
    this.elStats.innerHTML = `<div class="section-title">Statistiques temps réel</div>
      <div class="card"><div class="statgrid">
        <span class="lbl">Vitesse max</span><span class="v">${s.maxSpeed.toFixed(0)} km/h</span>
        <span class="lbl">Vitesse moy.</span><span class="v">${s.avgSpeed.toFixed(0)} km/h</span>
        <span class="lbl">Durée</span><span class="v">${fmtDur(s.duration)}</span>
        <span class="lbl">Longueur</span><span class="v">${Math.round(s.length)} m</span>
        <span class="lbl">Hauteur max</span><span class="v">${s.height.toFixed(0)} m</span>
        <span class="lbl">Descente max</span><span class="v">${s.drop.toFixed(0)} m</span>
        <span class="lbl">G max</span><span class="v">${s.maxPosG.toFixed(1)} g</span>
        <span class="lbl">G négatif</span><span class="v">${s.maxNegG.toFixed(1)} g</span>
        <span class="lbl">G latéral</span><span class="v">${s.maxLatG.toFixed(1)} g</span>
        <span class="lbl">Airtime</span><span class="v">${s.airtime.toFixed(1)} s</span>
        <span class="lbl">Inversions</span><span class="v">${s.inversions}</span>
        <span class="lbl">Capacité</span><span class="v">${s.capacity}/h</span>
        <span class="lbl">Sensations</span><span class="v">${s.excitement.toFixed(1)}/10 <span class="badge ${ex.cls}">${ex.txt}</span></span>
        <span class="lbl">Intensité</span><span class="v">${s.intensity.toFixed(1)}/10 <span class="badge ${inten.cls}">${inten.txt}</span></span>
        <span class="lbl">Nausée</span><span class="v">${s.nausea.toFixed(1)}/10 <span class="badge ${nau.cls}">${nau.txt}</span></span>
        <span class="lbl">Sécurité</span><span class="v">${s.safety.toFixed(1)}/10 <span class="badge ${saf.cls}">${saf.txt}</span></span>
      </div></div>
      ${s.valid ? '<div class="badge ok">✓ Parcours valide</div>' :
        `<div class="card">${s.problems.map(p => `<div class="badge ko" style="display:block;margin:3px 0">⚠ ${p}</div>`).join('')}</div>`}
      <div class="row"><span class="lbl">Coût total</span><span class="v">${fmtMoney(s.cost)}</span></div>`;
  }

  renderActions() {
    const el = this.elActions;
    el.innerHTML = '';
    if (this.phase === 'type') return;
    if (this.phase === 'place') {
      const hint = document.createElement('div');
      hint.className = 'sub';
      hint.textContent = 'Clique sur le terrain pour placer la gare du coaster.';
      el.appendChild(hint);
      const cancelBtn = document.createElement('button');
      cancelBtn.textContent = 'Annuler';
      cancelBtn.addEventListener('click', () => this.cancel());
      el.appendChild(cancelBtn);
      return;
    }
    const row = document.createElement('div');
    row.className = 'btnrow';
    const undoBtn = document.createElement('button');
    undoBtn.textContent = '↩ Annuler section';
    undoBtn.addEventListener('click', () => {
      if (undoPiece(this.track)) {
        this.cursor = cursorAtEnd(this.track);
        this.rebuild();
      }
    });
    const testBtn = document.createElement('button');
    testBtn.textContent = this.testRide ? '⏹ Stop test' : '▶ Tester';
    testBtn.addEventListener('click', () => this.toggleTest());
    const openBtn = document.createElement('button');
    openBtn.textContent = '🏁 Ouvrir au public';
    openBtn.disabled = !this.sim || !this.sim.stats || !this.sim.stats.valid;
    openBtn.addEventListener('click', () => this.openToPublic());
    const closeBtn = document.createElement('button');
    closeBtn.textContent = '🔧 Fermer le circuit';
    closeBtn.title = 'Ajoute automatiquement descente, remise à plat et freins pour terminer le parcours';
    closeBtn.addEventListener('click', () => this.autoClose());
    const delBtn = document.createElement('button');
    delBtn.textContent = '🗑 Abandonner';
    delBtn.addEventListener('click', () => this.cancel());
    row.append(undoBtn, testBtn, openBtn, closeBtn, delBtn);
    el.appendChild(row);
  }

  toggleTest() {
    if (this.testRide) {
      this.stopTest();
      this.renderActions();
      return;
    }
    if (!this.sim || !this.sim.stats) return;
    const ride = this.buildRide();
    ride.open = true;
    ride.price = 0;
    for (const t of ride.trains) { t.state = 'station'; t.wait = 0.5 + ride.trains.indexOf(t) * 2; }
    this.testRide = ride;
    this.game.world.scene.add(ride.group);
    this.game.toast('Test en cours — regarde le circuit !', 'ok');
  }

  stopTest() {
    if (this.testRide) {
      this.game.world.scene.remove(this.testRide.group);
      this.testRide = null;
    }
  }

  buildRide() {
    const ride = this.game.makeRide(this.track, this.type, this.sim);
    return ride;
  }

  openToPublic() {
    this.clearGhost();
    this.autoClose();
    const s = this.sim.stats;
    if (this.game.state.money < s.cost) {
      this.game.toast(`Fonds insuffisants (${fmtMoney(s.cost)} requis)`, 'err');
      return;
    }
    this.game.state.money -= s.cost;
    this.game.state.stats.expenseToday += s.cost;
    const ride = this.game.makeRide(this.track, this.type, this.sim);
    ride.open = true;
    ride.price = Math.max(0, Math.round(s.excitement * 2.5));
    ride.reliability = 0.8 + s.safety * 0.018;
    this.game.registerRide(ride);
    this.game.toast(`${ride.name} ouvert ! Coût : ${fmtMoney(s.cost)}`, 'ok');
    this.track = null;
    this.sim = null;
    this.phase = 'type';
    this.stopTest();
    this.close();
  }

  updateTest(dt) {
    if (this.testRide) {
      this.testRide.update(dt, {});
    }
  }
}
