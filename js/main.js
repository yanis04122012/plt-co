import * as THREE from 'three';
import { World } from './park/world.js';
import { ParkBuilder } from './park/build.js';
import { GuestManager } from './sim/guests.js';
import { StaffManager, hireStaff } from './sim/staff.js';
import { Ride, dailyBreakdownCheck } from './sim/rides.js';
import { CoasterEditor } from './coaster/editor.js';
import { UI } from './ui/hud.js';
import { defaultState, plotSize, plotUpgradeCost, dailyInterest, staffWages, dailyRideCosts, parkRating, guestArrivalRate } from './econ/state.js';
import { FACILITY_CATALOG, SCENERY_CATALOG } from './park/catalog.js';
import { TYPE_BY_ID } from './coaster/catalog.js';
import { simulate } from './coaster/physics.js';
import { fmtMoney, fmtDate } from './utils.js';

const DAY_LENGTH = 24;

export class Game {
  constructor() {
    this.world = new World(document.getElementById('game'));
    this.state = defaultState();
    this.parkBuilder = new ParkBuilder(this.world.scene, this.state);
    this.guests = new GuestManager(this.world.scene, this.state, this.parkBuilder);
    this.staffMgr = new StaffManager(this.world.scene, this.state, this.parkBuilder);
    this.editor = new CoasterEditor(this);
    this.ui = new UI(this);
    this.mode = null;
    this.speed = 1;
    this.selectedRide = null;
    this.facilityDefs = Object.fromEntries(FACILITY_CATALOG.map(f => [f.id, f]));
    this.renderer3d = this.world.renderer;
    this.bindEvents();
    this.world.buildGround(plotSize(this.state));
    this.world.camera.position.set(35, 30, 45);
    this.toast('Bienvenue dans Ultimate Coaster Park ! Commence par construire une montagne russe 🎢', 'ok');
  }

  bindEvents() {
    const dom = this.renderer3d.domElement;
    dom.addEventListener('click', (ev) => this.onClick(ev));
    dom.addEventListener('contextmenu', (ev) => ev.preventDefault());
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (this.editor.active) this.editor.cancel();
        else this.setMode(null);
      }
      if (ev.key === 'r' || ev.key === 'R') {
        if (this.editor.active) this.editor.rotate();
      }
    });
    document.querySelectorAll('#toolbar .tool').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode === 'coaster') {
          this.setMode('coaster');
          this.editor.open();
        } else if (this.mode === mode && this.ui.mode === mode) {
          this.setMode(null);
        } else {
          this.setMode(mode);
          this.ui.openMode(mode);
        }
      });
    });
    document.querySelectorAll('#hud-speed button').forEach(btn => {
      btn.addEventListener('click', () => {
        this.speed = Number(btn.dataset.speed);
        document.querySelectorAll('#hud-speed button').forEach(b => b.classList.toggle('active', b === btn));
      });
    });
    document.getElementById('btn-save').addEventListener('click', () => this.save());
    document.getElementById('btn-load').addEventListener('click', () => this.load());
    document.getElementById('btn-help').addEventListener('click', () => {
      document.getElementById('help-modal').classList.remove('hidden');
    });
    document.getElementById('help-close').addEventListener('click', () => {
      document.getElementById('help-modal').classList.add('hidden');
    });
  }

  setMode(mode) {
    this.mode = mode;
    document.querySelectorAll('#toolbar .tool').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    if (mode !== 'coaster' && !this.editor.active) {
      this.editor.close();
    }
    if (mode === null) {
      this.ui.closePanel();
      this.ui.hideRideInfo();
      this.selectedRide = null;
    }
  }

  toast(msg, cls = '') {
    const container = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = `toast ${cls}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4000);
    while (container.children.length > 4) container.firstChild.remove();
  }

  onClick(ev) {
    if (ev.button !== 0) return;
    if (this.editor.active) {
      const pt = this.world.pickGround(ev);
      if (pt && this.editor.handleGroundClick(pt)) return;
    }
    const pt = this.world.pickGround(ev);
    if (!pt) return;
    switch (this.mode) {
      case 'path': this.placePath(pt); break;
      case 'scenery': this.placeScenery(pt); break;
      case 'facility': this.placeFacility(pt); break;
      case 'staff': case 'finance': case 'research': case 'park': break;
      default: this.pickRide(ev);
    }
  }

  placePath(pt) {
    const cell = this.parkBuilder.snapToCell(pt);
    if (this.ui.pathRemove) {
      const r = this.parkBuilder.removePath(cell.x, cell.z);
      if (!r.ok && r.msg) this.toast(r.msg, 'err');
      return;
    }
    const cost = 25;
    if (this.state.money < cost) { this.toast('Fonds insuffisants', 'err'); return; }
    const r = this.parkBuilder.addPath(cell.x, cell.z);
    if (r.ok) {
      this.state.money -= cost;
      this.state.stats.expenseToday += cost;
      this.parkBuilder.rebuildPaths();
    } else if (r.msg) {
      this.toast(r.msg, 'err');
    }
  }

  placeScenery(pt) {
    const id = this.ui.selScenery;
    if (!id) { this.toast('Choisis d\'abord un objet dans le panneau', 'err'); return; }
    const item = SCENERY_CATALOG.find(s => s.id === id);
    if (this.state.money < item.cost) { this.toast('Fonds insuffisants', 'err'); return; }
    const r = this.parkBuilder.placeScenery(id, this.ui.selTheme, pt);
    if (r.ok) {
      this.state.money -= item.cost;
      this.state.stats.expenseToday += item.cost;
      this.editor.resimulate();
    } else {
      this.toast(r.msg, 'err');
    }
  }

  placeFacility(pt) {
    const fid = this.ui.selFacility;
    if (!fid) { this.toast('Choisis d\'abord un bâtiment', 'err'); return; }
    const f = FACILITY_CATALOG.find(x => x.id === fid);
    if (this.state.money < f.cost) { this.toast('Fonds insuffisants', 'err'); return; }
    const r = this.parkBuilder.placeFacility(fid, pt);
    if (r.ok) {
      this.state.money -= f.cost;
      this.state.stats.expenseToday += f.cost;
      if (fid === 'entrance') {
        this.toast('Entrée placée ! Relie-la aux chemins puis aux attractions.', 'ok');
        this.world.controls.target.set(r.entry.x, 2, r.entry.z);
      }
    } else {
      this.toast(r.msg, 'err');
    }
  }

  pickRide(ev) {
    const rideGroups = this.state.rides.map(r => r.group);
    if (rideGroups.length === 0) { this.ui.hideRideInfo(); return; }
    const obj = this.world.pickObject(ev, rideGroups);
    if (obj) {
      let o = obj;
      while (o && !o.userData.ride) o = o.parent;
      if (o && o.userData.ride) {
        this.selectedRide = o.userData.ride;
        this.ui.showRideInfo(this.selectedRide);
        return;
      }
    }
    this.ui.hideRideInfo();
    this.selectedRide = null;
  }

  makeRide(track, type, sim) {
    const ride = new Ride(track, type, sim, this.state.research);
    ride.setPosition(track.origin, track.yaw);
    ride.findEntrance(this.parkBuilder);
    ride.name = track.name || type.name;
    return ride;
  }

  registerRide(ride) {
    this.state.rides.push(ride);
    this.world.scene.add(ride.group);
    ride.findEntrance(this.parkBuilder);
  }

  deleteRide(ride) {
    const refund = Math.round((ride.stats.cost || 10000) * 0.3);
    this.state.money += refund;
    this.state.rides = this.state.rides.filter(r => r !== ride);
    this.world.scene.remove(ride.group);
    this.toast(`${ride.name} détruit. Restitution : ${fmtMoney(refund)}`, 'ok');
  }

  hireStaff(role) {
    const s = hireStaff(role, this.state);
    if (s) this.toast(`${s.name} (${s.role}) embauché — ${fmtMoney(s.salary)}/jour`, 'ok');
  }

  fireStaff(id) {
    const idx = this.state.staff.findIndex(s => s.id === id);
    if (idx >= 0) {
      const [s] = this.state.staff.splice(idx, 1);
      this.toast(`${s.name} licencié`, '');
    }
  }

  expandPlot() {
    const cost = plotUpgradeCost(this.state);
    if (this.state.money < cost) { this.toast(`Il faut ${fmtMoney(cost)}`, 'err'); return; }
    this.state.money -= cost;
    this.state.stats.expenseToday += cost;
    this.state.plotLevel++;
    this.world.buildGround(plotSize(this.state));
    this.toast(`Terrain agrandi : ${plotSize(this.state)} × ${plotSize(this.state)} m !`, 'ok');
  }

  updateHUD() {
    const st = this.state;
    document.querySelector('#hud-money span').textContent = fmtMoney(st.money);
    document.querySelector('#hud-guests span').textContent = this.guests.guests.length;
    const rating = parkRating(st, this.guests.averageHappiness());
    document.querySelector('#hud-rating span').textContent = rating.toFixed(1) + '/10';
    document.querySelector('#hud-date span').textContent = fmtDate(st.day);
  }

  dailyTick() {
    const st = this.state;
    const wages = staffWages(st);
    const maintenance = dailyRideCosts(st) / 28;
    const interest = dailyInterest(st);
    const marketingCost = 0;
    const total = wages + maintenance + interest + marketingCost;
    st.money -= total;
    st.stats.expenseToday += total;

    for (const ride of st.rides) {
      if (dailyBreakdownCheck(ride)) {
        const mechBonus = this.staffMgr.counts().mechanic > 0 ? 0.5 : 1;
        if (Math.random() < mechBonus) {
          ride.triggerBreakdown();
          this.toast(`⚡ ${ride.name} est en panne ! Un mécanicien est requis.`, 'err');
        }
      }
      ride.incomeToday = 0;
      ride.ridersToday = 0;
    }

    const techs = this.staffMgr.counts().technician;
    for (const ride of st.rides) {
      ride.reliability = Math.min(0.98, ride.reliability + 0.004 * techs);
    }

    st.researchPoints += 1 + this.staffMgr.counts().manager * 0.5;

    st.stats.cleanliness = Math.max(0, st.stats.cleanliness - 0.05 + this.staffMgr.counts().cleaner * 0.03);
    const sec = this.staffMgr.counts().security;
    if (sec > 0) st.stats.vandalism = Math.max(0, st.stats.vandalism - 0.1 * sec);
    else st.stats.vandalism = Math.min(1, st.stats.vandalism + 0.02);

    st.stats.incomeHistory.push(st.stats.incomeToday);
    st.stats.expenseHistory.push(st.stats.expenseToday);
    st.stats.guestsHistory.push(st.stats.guestsToday);
    if (st.stats.incomeHistory.length > 56) {
      st.stats.incomeHistory.shift();
      st.stats.expenseHistory.shift();
      st.stats.guestsHistory.shift();
    }

    st.stats.incomeToday = 0;
    st.stats.expenseToday = 0;
    st.stats.guestsToday = 0;

    if (st.marketing.daysLeft > 0) st.marketing.daysLeft--;

    if (st.money < -20000) {
      this.toast('⚠ Faillite imminente ! Réduis les dépenses ou emprunte.', 'err');
    }
  }

  update(dt) {
    const st = this.state;
    st.day += dt / DAY_LENGTH;
    if (this.lastDay === undefined) this.lastDay = Math.floor(st.day);
    while (Math.floor(st.day) > this.lastDay) {
      this.lastDay++;
      this.dailyTick();
    }

    this.parkBuilder.rebuildPaths();
    const rating = parkRating(st, this.guests.averageHappiness());
    const hasEntrance = this.parkBuilder.facilitiesOfType('entrance').length > 0;
    const rate = hasEntrance ? guestArrivalRate(st, rating) : 0;
    this.guests.spawn(rate * dt, rating);
    this.guests.update(dt, {
      rating,
      facilityDefs: this.facilityDefs,
      onLeave: (g) => this.guests.onLeave(g),
      notify: (msg, cls) => this.toast(msg, cls),
    });
    this.staffMgr.update(dt);
    for (const ride of st.rides) {
      if (!ride.entranceCell) ride.findEntrance(this.parkBuilder);
      ride.update(dt, {
        onGuestAbandons: (g) => { g.happiness -= 8; },
      });
    }
    this.editor.updateTest(dt);
    this.updateHUD();
  }

  save() {
    const st = this.state;
    const data = {
      money: st.money, loan: st.loan, day: st.day, entryPrice: st.entryPrice,
      plotLevel: st.plotLevel, researchPoints: st.researchPoints,
      research: st.research, paths: st.paths, scenery: st.scenery, facilities: st.facilities,
      staff: st.staff, stats: st.stats, marketing: st.marketing,
      rides: st.rides.map(r => ({
        name: r.name, typeId: r.type.id, price: r.price, open: r.open,
        reliability: r.reliability, totalRiders: r.totalRiders,
        track: {
          type: r.track.type, colors: r.track.colors, trains: r.track.trains, cars: r.track.cars,
          origin: r.track.origin.toArray(), yaw: r.track.yaw,
          samples: r.track.samples.map(s => ({ p: s.p.toArray(), f: s.f.toArray(), u: s.u.toArray(), lift: s.lift, brake: s.brake, launch: s.launch, station: s.station })),
          pieces: r.track.pieces,
        },
      })),
    };
    localStorage.setItem('ucp_save', JSON.stringify(data));
    this.toast('Partie sauvegardée 💾', 'ok');
  }

  load() {
    const raw = localStorage.getItem('ucp_save');
    if (!raw) { this.toast('Aucune sauvegarde trouvée', 'err'); return; }
    try {
      const data = JSON.parse(raw);
      const st = defaultState();
      Object.assign(st, {
        money: data.money, loan: data.loan, day: data.day, entryPrice: data.entryPrice,
        plotLevel: data.plotLevel, researchPoints: data.researchPoints,
        research: data.research, paths: data.paths, scenery: data.scenery,
        facilities: data.facilities, staff: data.staff, stats: data.stats, marketing: data.marketing,
      });
      this.state = st;
      this.parkBuilder.state = st;
      this.guests.state = st;
      this.staffMgr.state = st;
      for (const r of this.state.rides) r.dispose(this.world.scene);
      st.rides = [];
      this.world.buildGround(plotSize(st));
      this.parkBuilder.rebuildSceneryMeshes();
      this.parkBuilder.rebuildFacilityMeshes();
      this.parkBuilder.pathDirty = true;
      this.parkBuilder.rebuildPaths();
      for (const rd of data.rides) {
        const track = {
          type: rd.track.type, colors: rd.track.colors, trains: rd.track.trains, cars: rd.track.cars,
          name: rd.name,
          origin: new THREE.Vector3().fromArray(rd.track.origin), yaw: rd.track.yaw,
          samples: rd.track.samples.map(s => ({
            p: new THREE.Vector3().fromArray(s.p), f: new THREE.Vector3().fromArray(s.f),
            u: new THREE.Vector3().fromArray(s.u), lift: s.lift, brake: s.brake, launch: s.launch, station: s.station,
          })),
          pieces: rd.track.pieces,
        };
        const type = TYPE_BY_ID[rd.typeId];
        const simResult = this.resimForLoad(track, type);
        const ride = this.makeRide(track, type, simResult);
        ride.open = rd.open;
        ride.price = rd.price;
        ride.reliability = rd.reliability;
        ride.totalRiders = rd.totalRiders || 0;
        this.registerRide(ride);
      }
      this.lastDay = Math.floor(st.day);
      this.toast('Partie chargée 📂', 'ok');
    } catch (err) {
      this.toast('Échec du chargement : ' + err.message, 'err');
    }
  }

  resimForLoad(track, type) {
    return simulate(track, type, this.state.research, 0);
  }
}

window.addEventListener('error', (ev) => {
  const box = document.getElementById('toasts');
  if (box) {
    const el = document.createElement('div');
    el.className = 'toast err';
    el.textContent = 'Erreur : ' + ev.message;
    box.appendChild(el);
    setTimeout(() => el.remove(), 8000);
  }
});

const game = new Game();
window.game = game;
let lastT = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  const sdt = dt * game.speed;
  if (sdt > 0) game.update(sdt);
  game.world.render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
