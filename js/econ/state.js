import { clamp } from '../utils.js';

export const PLOT_START = 90;
export const PLOT_INCREMENT = 60;
export const MAX_PLOTS = 4;

export function defaultState() {
  return {
    money: 60000,
    loan: 0,
    day: 0,
    entryPrice: 15,
    plotLevel: 0,
    researchPoints: 2,
    research: { unlocked: [] },
    researchQueue: null,
    researchProgress: 0,
    rides: [],
    paths: {},
    scenery: [],
    facilities: [],
    staff: [],
    litter: [],
    marketing: { campaign: null, daysLeft: 0 },
    stats: {
      guestsToday: 0, guestsTotal: 0,
      incomeToday: 0, expenseToday: 0,
      incomeHistory: [], expenseHistory: [],
      guestsHistory: [],
      cleanliness: 1, vandalism: 0,
    },
    nextGuestId: 1,
  };
}

export function plotSize(state) {
  return PLOT_START + state.plotLevel * PLOT_INCREMENT;
}

export function plotUpgradeCost(state) {
  return 25000 * Math.pow(2.2, state.plotLevel);
}

export function inPlot(state, x, z) {
  const half = plotSize(state) / 2;
  return Math.abs(x) <= half && Math.abs(z) <= half;
}

export function loanMonthlyPayment(state) {
  return state.loan * 0.012;
}

export function dailyInterest(state) {
  return state.loan * 0.012 / 28;
}

export function takeLoan(state, amount) {
  state.loan += amount;
  state.money += amount;
}

export function repayLoan(state, amount) {
  const a = Math.min(amount, state.loan, state.money);
  state.loan -= a;
  state.money -= a;
  return a;
}

export function staffWages(state) {
  return state.staff.reduce((sum, s) => sum + s.salary, 0);
}

export function dailyRideCosts(state) {
  let total = 0;
  for (const ride of state.rides) {
    const type = ride.type;
    const f = type.maintenanceFactor || 1;
    total += (300 + ride.track.samples.length * 1.2) * f * (ride.open ? 1 : 0.3);
  }
  return total;
}

export function parkRating(state, avgHappiness) {
  const s = state.stats;
  const rideQuality = state.rides.length > 0
    ? state.rides.reduce((sum, r) => sum + (r.sim?.stats?.excitement || 0), 0) / state.rides.length / 10
    : 0.2;
  const cleanliness = clamp(s.cleanliness, 0, 1);
  const variety = clamp(state.rides.length / 5, 0, 1);
  const sceneryCount = state.scenery.length;
  const decor = clamp(sceneryCount / 40, 0, 1);
  const rating = 1 + rideQuality * 4.5 + cleanliness * 1.8 + variety * 1.2 + decor * 1.2 + clamp(avgHappiness, 0, 1) * 1.5;
  return clamp(rating, 0, 10);
}

export function guestArrivalRate(state, rating) {
  const priceFactor = 1 / (1 + Math.pow(state.entryPrice / 18, 2.4));
  const ratingFactor = Math.pow(rating / 5, 2.2);
  const season = 1 + 0.35 * Math.sin(state.day / 336 * Math.PI * 2 + 1.2);
  const marketing = state.marketing.daysLeft > 0 ? 1.6 : 1;
  const capacityFactor = clamp(1 - state.stats.guestsToday / 400, 0.1, 1);
  const base = 14;
  return Math.max(0, base * priceFactor * ratingFactor * season * marketing * capacityFactor);
}
