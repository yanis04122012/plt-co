import { fmtMoney, fmtDate } from '../utils.js';
import { SCENERY_CATALOG, FACILITY_CATALOG, STAFF_ROLES, MARKETING_CAMPAIGNS, THEMES } from '../park/catalog.js';
import { RESEARCH_TREE, RESEARCH_BY_ID } from '../coaster/catalog.js';
import { plotUpgradeCost, plotSize, takeLoan, repayLoan, loanMonthlyPayment, parkRating, staffWages } from '../econ/state.js';
import { rateLabel } from '../coaster/physics.js';

const e = (tag, cls, html) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html !== undefined) el.innerHTML = html;
  return el;
};

export class UI {
  constructor(game) {
    this.game = game;
    this.mode = null;
    this.selScenery = null;
    this.selTheme = 'standard';
    this.selFacility = null;
    this.pathRemove = false;
    this.panel = document.getElementById('panel');
    this.title = document.getElementById('panel-title');
    this.body = document.getElementById('panel-body');
    document.getElementById('panel-close').addEventListener('click', () => {
      this.panel.classList.add('hidden');
      this.game.setMode(null);
    });
    this.rideInfo = document.getElementById('ride-info');
  }

  openMode(mode) {
    this.mode = mode;
    this.panel.classList.remove('hidden');
    this.render();
  }

  closePanel() {
    this.panel.classList.add('hidden');
    this.mode = null;
  }

  render() {
    const g = this.game;
    switch (this.mode) {
      case 'path': this.renderPath(); break;
      case 'scenery': this.renderScenery(); break;
      case 'facility': this.renderFacility(); break;
      case 'staff': this.renderStaff(); break;
      case 'finance': this.renderFinance(); break;
      case 'research': this.renderResearch(); break;
      case 'park': this.renderPark(); break;
      default: this.body.innerHTML = '';
    }
  }

  renderPath() {
    const g = this.game;
    this.title.textContent = '🛤 Chemins';
    this.body.innerHTML = '';
    this.body.appendChild(e('div', 'sub', 'Clique sur le terrain pour poser un chemin (25 € par case). Les visiteurs ne circulent que sur les chemins : relie l\'entrée, les gares et les boutiques.'));
    const row = e('div', 'btnrow');
    const place = e('button', this.pathRemove ? '' : 'active', 'Poser');
    const remove = e('button', this.pathRemove ? 'active' : '', 'Supprimer');
    place.addEventListener('click', () => { this.pathRemove = false; this.render(); });
    remove.addEventListener('click', () => { this.pathRemove = true; this.render(); });
    row.append(place, remove);
    this.body.appendChild(row);
    this.body.appendChild(e('div', 'sub', `${Object.keys(g.state.paths).length} cases de chemin`));
  }

  renderScenery() {
    const g = this.game;
    this.title.textContent = '🌳 Décor';
    this.body.innerHTML = '';
    const tabs = e('div', 'tabbar');
    const unlockedThemes = ['standard', 'western', 'jungle', 'fantasy'];
    if (g.state.research.unlocked.includes('theming1')) unlockedThemes.push('medieval', 'futuristic', 'space');
    for (const th of Object.keys(THEMES)) {
      if (!unlockedThemes.includes(th)) continue;
      const b = e('button', this.selTheme === th ? 'active' : '', `${THEMES[th].icon} ${THEMES[th].name}`);
      b.addEventListener('click', () => { this.selTheme = th; this.render(); });
      tabs.appendChild(b);
    }
    this.body.appendChild(tabs);
    const items = SCENERY_CATALOG.filter(s => s.themes.includes(this.selTheme));
    for (const item of items) {
      const card = e('div', 'card');
      card.innerHTML = `<h4>${item.name} <span class="sub">— ${fmtMoney(item.cost)}</span></h4>
        <div class="sub">Bonus décor +${item.boost}${item.bin ? ' · les visiteurs y jettent leurs déchets' : ''}${item.rest ? ' · repos' : ''}</div>`;
      card.style.cursor = 'pointer';
      if (this.selScenery === item.id) card.style.borderColor = 'var(--accent)';
      card.addEventListener('click', () => { this.selScenery = item.id; this.render(); });
      this.body.appendChild(card);
    }
    this.body.appendChild(e('div', 'sub', this.selScenery ? 'Clique sur le terrain pour placer l\'objet sélectionné.' : 'Choisis un objet à placer.'));
  }

  renderFacility() {
    const g = this.game;
    this.title.textContent = '🏪 Bâtiments';
    this.body.innerHTML = '';
    for (const f of FACILITY_CATALOG) {
      const count = g.state.facilities.filter(x => x.fid === f.id).length;
      const card = e('div', 'card');
      card.innerHTML = `<h4>${f.icon} ${f.name} ${count ? `<span class="badge ok">×${count}</span>` : ''}</h4>
        <div class="sub">${fmtMoney(f.cost)}${f.income ? ` · revenus ~${f.income} €/client` : ''}
        ${f.hunger ? ' · réduit la faim' : ''}${f.thirst ? ' · réduit la soif' : ''}${f.bladder ? ' · sanitaires' : ''}${f.nausea ? ' · apaise la nausée' : ''}</div>`;
      card.style.cursor = 'pointer';
      if (this.selFacility === f.id) card.style.borderColor = 'var(--accent)';
      card.addEventListener('click', () => { this.selFacility = f.id; this.render(); });
      this.body.appendChild(card);
    }
    this.body.appendChild(e('div', 'sub', this.selFacility ? 'Clique sur le terrain pour construire (certain d\'un chemin à proximité !).' : 'Choisis un bâtiment.'));
  }

  renderStaff() {
    const g = this.game;
    this.title.textContent = '👷 Personnel';
    this.body.innerHTML = '';
    this.body.appendChild(e('div', 'section-title', 'Embaucher'));
    for (const [role, def] of Object.entries(STAFF_ROLES)) {
      const count = g.state.staff.filter(s => s.role === role).length;
      const card = e('div', 'card');
      card.innerHTML = `<div class="row"><h4>${def.icon} ${def.name} <span class="sub">×${count}</span></h4>
        <button data-hire="${role}">Embaucher</button></div>
        <div class="sub">${def.desc} · salaire ~${def.salary} €/j</div>`;
      card.querySelector('[data-hire]').addEventListener('click', () => {
        g.hireStaff(role);
        this.render();
      });
      this.body.appendChild(card);
    }
    this.body.appendChild(e('div', 'section-title', `Équipe (${g.state.staff.length}) — Masse salariale ${fmtMoney(staffWages(g.state))}/jour`));
    if (g.state.staff.length === 0) this.body.appendChild(e('div', 'sub', 'Aucun employé pour le moment.'));
    for (const s of g.state.staff) {
      const card = e('div', 'card');
      card.innerHTML = `<div class="row"><span>${STAFF_ROLES[s.role].icon} <b>${s.name}</b><br><span class="sub">${STAFF_ROLES[s.role].name}</span></span>
        <span><span class="badge ${s.efficiency > 1.05 ? 'ok' : s.efficiency < 0.85 ? 'ko' : 'warn'}">eff. ${(s.efficiency * 100).toFixed(0)}%</span> ${fmtMoney(s.salary)}/j
        <button data-fire="${s.id}">🚪</button></span></div>`;
      card.querySelector(`[data-fire="${s.id}"]`).addEventListener('click', () => {
        g.fireStaff(s.id);
        this.render();
      });
      this.body.appendChild(card);
    }
  }

  renderFinance() {
    const g = this.game;
    const st = g.state;
    this.title.textContent = '📈 Finances';
    this.body.innerHTML = '';
    this.body.appendChild(e('div', 'card', `<div class="statgrid">
      <span class="lbl">Trésorerie</span><span class="v" style="color:var(--good)">${fmtMoney(st.money)}</span>
      <span class="lbl">Revenus du jour</span><span class="v" style="color:var(--good)">+${fmtMoney(st.stats.incomeToday)}</span>
      <span class="lbl">Dépenses du jour</span><span class="v" style="color:var(--bad)">-${fmtMoney(st.stats.expenseToday)}</span>
      <span class="lbl">Emprunt en cours</span><span class="v">${fmtMoney(st.loan)}</span>
      <span class="lbl">Intérêts/jour</span><span class="v">${fmtMoney(st.loan * 0.012 / 28)}</span>
      <span class="lbl">Visiteurs aujourd'hui</span><span class="v">${st.stats.guestsToday}</span>
      <span class="lbl">Visiteurs au total</span><span class="v">${st.stats.guestsTotal}</span>
    </div>`));

    const priceCard = e('div', 'card');
    priceCard.innerHTML = `<div class="row"><span class="lbl">Prix d'entrée</span><span class="v" id="entry-val">${fmtMoney(st.entryPrice)}</span></div>
      <input type="range" id="entry-price" min="0" max="60" step="1" value="${st.entryPrice}">`;
    priceCard.querySelector('#entry-price').addEventListener('input', (ev) => {
      st.entryPrice = Number(ev.target.value);
      priceCard.querySelector('#entry-val').textContent = fmtMoney(st.entryPrice);
    });
    this.body.appendChild(priceCard);

    this.body.appendChild(e('div', 'section-title', 'Attractions — prix et revenus'));
    for (const ride of st.rides) {
      const card = e('div', 'card');
      card.innerHTML = `<div class="row"><span>🎢 <b>${ride.name}</b><br><span class="sub">${ride.ridersToday} riders aujourd'hui · ${fmtMoney(ride.incomeToday)}</span></span>
        <span style="width:120px"><input type="number" min="0" max="50" value="${ride.price}" data-price="${ride.id}" style="width:70px"></span></div>`;
      card.querySelector(`[data-price="${ride.id}"]`).addEventListener('change', (ev) => {
        ride.price = Math.max(0, Number(ev.target.value) || 0);
      });
      this.body.appendChild(card);
    }
    if (st.rides.length === 0) this.body.appendChild(e('div', 'sub', 'Aucune attraction. Construis ta première montagne russe !'));

    this.body.appendChild(e('div', 'section-title', 'Emprunts'));
    const loanRow = e('div', 'btnrow');
    for (const amount of [10000, 50000, 200000]) {
      const b = e('button', '', `Emprunter ${fmtMoney(amount)}`);
      b.addEventListener('click', () => { takeLoan(st, amount); g.toast(`Emprunt de ${fmtMoney(amount)} contracté`, 'ok'); this.render(); });
      loanRow.appendChild(b);
    }
    const repay = e('button', '', `Rembourser 10 000 €`);
    repay.addEventListener('click', () => {
      const done = repayLoan(st, 10000);
      g.toast(done > 0 ? `Remboursement : ${fmtMoney(done)}` : 'Fonds insuffisants', done > 0 ? 'ok' : 'err');
      this.render();
    });
    loanRow.appendChild(repay);
    this.body.appendChild(loanRow);

    if (st.research.unlocked.includes('marketing1')) {
      this.body.appendChild(e('div', 'section-title', 'Marketing'));
      for (const c of MARKETING_CAMPAIGNS) {
        const b = e('button', '', `${c.name} — ${fmtMoney(c.cost)} (${c.days} j)`);
        b.style.margin = '3px';
        b.addEventListener('click', () => {
          if (st.money < c.cost) { g.toast('Fonds insuffisants', 'err'); return; }
          st.money -= c.cost;
          st.stats.expenseToday += c.cost;
          st.marketing = { campaign: c.id, daysLeft: c.days };
          g.toast(`Campagne lancée : ${c.name}`, 'ok');
          this.render();
        });
        this.body.appendChild(b);
      }
      if (st.marketing.daysLeft > 0) {
        this.body.appendChild(e('div', 'sub', `Campagne en cours : encore ${st.marketing.daysLeft} jours (+60 % de fréquentation).`));
      }
    }
  }

  renderResearch() {
    const g = this.game;
    const st = g.state;
    this.title.textContent = '🔬 Recherche & développement';
    this.body.innerHTML = '';
    this.body.appendChild(e('div', 'card', `<div class="row"><span class="lbl">Points de recherche</span><span class="v">${st.researchPoints} 🔬</span></div>
      <div class="sub">+1 point/jour de base, bonus avec les gestionnaires.</div>`));
    for (const node of RESEARCH_TREE) {
      const unlocked = st.research.unlocked.includes(node.id);
      const needsMet = node.needs.every(n => st.research.unlocked.includes(n));
      const card = e('div', 'card');
      card.innerHTML = `<div class="row"><span>${node.icon} <b>${node.name}</b><br><span class="sub">${node.desc}</span></span>
        <span>${unlocked ? '<span class="badge ok">Débloqué</span>' :
          needsMet ? `<button data-res="${node.id}">${node.cost} 🔬</button>` :
          '<span class="badge ko">🔒 Verrouillé</span>'}</span></div>`;
      if (!unlocked && needsMet) {
        card.querySelector(`[data-res="${node.id}"]`).addEventListener('click', () => {
          if (st.researchPoints < node.cost) { g.toast('Pas assez de points de recherche', 'err'); return; }
          st.researchPoints -= node.cost;
          st.research.unlocked.push(node.id);
          g.toast(`Recherche achevée : ${node.name} !`, 'ok');
          this.render();
        });
      }
      this.body.appendChild(card);
    }
  }

  renderPark() {
    const g = this.game;
    const st = g.state;
    this.title.textContent = '🏞 Parc';
    this.body.innerHTML = '';
    const rating = parkRating(st, g.guests.averageHappiness());
    const rl = rateLabel(rating);
    this.body.appendChild(e('div', 'card', `<div class="row"><span class="lbl">Réputation</span>
      <span class="v">${rating.toFixed(1)}/10 <span class="badge ${rl.cls}">${rl.txt}</span></span></div>
      <div class="bar"><div style="width:${rating * 10}%;background:var(--accent)"></div></div>
      <div class="sub" style="margin-top:6px">Basée sur la qualité des attractions, la propreté (${(st.stats.cleanliness * 100).toFixed(0)} %),
      la variété, les décors et le bonheur des visiteurs.</div>`));
    this.body.appendChild(e('div', 'card', `<div class="statgrid">
      <span class="lbl">Visiteurs présents</span><span class="v">${g.guests.guests.length}</span>
      <span class="lbl">Bonheur moyen</span><span class="v">${(g.guests.averageHappiness() * 100).toFixed(0)} %</span>
      <span class="lbl">Déchets au sol</span><span class="v">${st.litter.length}</span>
      <span class="lbl">Terrain actuel</span><span class="v">${plotSize(st)} × ${plotSize(st)} m</span>
      <span class="lbl">Employés</span><span class="v">${st.staff.length}</span>
      <span class="lbl">Date</span><span class="v">${fmtDate(st.day)}</span>
    </div>`));
    const exp = e('div', 'card');
    exp.innerHTML = `<div class="row"><span>🌍 <b>Agrandir le terrain</b><br><span class="sub">+60 m dans chaque direction</span></span>
      <button id="expand">${fmtMoney(plotUpgradeCost(st))}</button></div>`;
    exp.querySelector('#expand').addEventListener('click', () => {
      g.expandPlot();
      this.render();
    });
    this.body.appendChild(exp);
    const del = e('div', 'sub', 'Astuce : les décors proches des gares augmentent les sensations perçues des coasters.');
    this.body.appendChild(del);
  }

  showRideInfo(ride) {
    const s = ride.stats;
    this.rideInfo.classList.remove('hidden');
    this.rideInfo.innerHTML = `<h3>🎢 ${ride.name}</h3>
      <div class="sub">${ride.type.name} · ${ride.open ? (ride.broken ? '<span class="badge ko">EN PANNE</span>' : '<span class="badge ok">Ouvert</span>') : '<span class="badge warn">Fermé</span>'}</div>
      <div class="statgrid" style="margin-top:6px">
        <span class="lbl">Sensations</span><span class="v">${s.excitement.toFixed(1)}/10</span>
        <span class="lbl">Intensité</span><span class="v">${s.intensity.toFixed(1)}/10</span>
        <span class="lbl">Nausée</span><span class="v">${s.nausea.toFixed(1)}/10</span>
        <span class="lbl">Sécurité</span><span class="v">${s.safety.toFixed(1)}/10</span>
        <span class="lbl">Capacité</span><span class="v">${s.capacity}/h</span>
        <span class="lbl">File d'attente</span><span class="v">${ride.queue.length} pers. (~${Math.round(ride.queueTime())} s)</span>
        <span class="lbl">Riders aujourd'hui</span><span class="v">${ride.ridersToday}</span>
        <span class="lbl">Revenus du jour</span><span class="v">${fmtMoney(ride.incomeToday)}</span>
      </div>
      <div class="row" style="margin-top:8px"><span class="lbl">Prix du tour</span>
        <input type="number" id="ride-price" min="0" max="60" value="${ride.price}" style="width:70px"></div>
      <div class="btnrow" style="margin-top:8px">
        <button id="ride-toggle">${ride.open ? 'Fermer' : 'Ouvrir'}</button>
        <button id="ride-delete">Détruire</button>
      </div>`;
    this.rideInfo.querySelector('#ride-price').addEventListener('change', (ev) => {
      ride.price = Math.max(0, Number(ev.target.value) || 0);
    });
    this.rideInfo.querySelector('#ride-toggle').addEventListener('click', () => {
      ride.open = !ride.open;
      this.showRideInfo(ride);
    });
    this.rideInfo.querySelector('#ride-delete').addEventListener('click', () => {
      this.game.deleteRide(ride);
      this.hideRideInfo();
    });
  }

  hideRideInfo() {
    this.rideInfo.classList.add('hidden');
  }
}
