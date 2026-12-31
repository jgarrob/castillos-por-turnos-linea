// IA rival: puntúa cada acción posible y elige la mejor con algo de variación (research §9).
// Niveles: easy (más ruido, sin contramedidas), normal y adaptive (usa el perfil del jugador).
// No modifica el estado ni consume su azar: usa un generador propio derivado de la semilla.

import { getParams } from '../rules/params.js';
import { makeRng } from '../rules/rng.js';
import { validateAction, limits } from '../rules/actions.js';
import { catapultUnitPrice } from '../rules/market.js';
import { foodConsumption, goldIncome } from '../rules/turn.js';
import { previewInvasion, previewInfiltration, previewCatapults } from '../rules/combat.js';
import { computeScore } from '../rules/scoring.js';
import { roundOf } from '../rules/state.js';
import { profileTendencies } from './profile.js';

const NOISE = { easy: 0.45, normal: 0.12, adaptive: 0.1 };

function clampInt(n, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.floor(n)));
}

/** Construye candidatos con una puntuación estimada. */
function candidates(state, level, tend) {
  const p = getParams();
  const idx = state.currentPlayer;
  const me = state.players[idx];
  const foe = state.players[1 - idx];
  const lim = limits(state);
  const prices = state.market.prices;
  const round = roundOf(state.turn);
  const final = state.phase === 'final';
  const smart = level !== 'easy';
  const out = [];
  const add = (action, score) => out.push({ action, score });

  const need = foodConsumption(me);
  const income = goldIncome(me);
  const foodTurns = need > 0 ? me.food / need : 99;
  const myScore = computeScore(me);
  const foeScore = computeScore(foe);
  const behind = foeScore > myScore * 1.1;
  const foodLot = p.market.foodLot;

  // ---- Pasar siempre es posible, pero casi nunca conviene ----
  add({ type: 'pass' }, 0.5);

  // ---- Comida: evitar la hambruna ----
  if (lim.buy.food > 0) {
    const wantUnits = Math.ceil((need * 10) / foodLot);
    const qty = clampInt(Math.min(wantUnits, lim.buy.food), 1, lim.buy.food);
    let s = 0;
    if (foodTurns < 1.5) s = 100;
    else if (foodTurns < 3) s = 60;
    else if (foodTurns < 6) s = 22;
    else if (foodTurns < 10) s = 6;
    add({ type: 'buy', item: 'food', qty }, s);
  }

  // ---- Reparar el castillo ----
  if (lim.repairGold > 0) {
    const frac = me.castleHp / me.castleMaxHp;
    const threat = foe.catapults > 0 ? 1 : 0;
    const eager = tend.catapults > 0.34 ? 0.65 : 0.45;
    let s = 0;
    if (frac < 0.25) s = 85;
    else if (frac < eager) s = 30 + 30 * threat;
    else if (frac < 0.8 && threat) s = 12;
    const gold = Math.min(lim.repairGold, Math.ceil(me.gold * 0.8));
    if (gold >= lim.repairUnitCost) add({ type: 'repair', gold }, s);
  }

  // ---- Infiltración ----
  if (lim.infiltrate) {
    const pv = previewInfiltration(state, idx);
    let s = pv.successChance * 90 - 8;
    if (pv.successChance < 0.25) s = -5;
    if (!smart) s *= 0.6;
    add({ type: 'infiltrate' }, s);
  }

  // ---- Invasión ----
  if (lim.invade > 0 && me.soldiers > 0) {
    const pv = previewInvasion(state, idx, me.soldiers);
    let s = pv.successChance * 100 - 10;
    const ratio = foe.soldiers > 0 ? me.soldiers / foe.soldiers : 9;
    if (pv.successChance < 0.2 && ratio < 1.4) s = -10;
    else if (ratio > 1.6 && round > 2) s = Math.max(s, 24 + 8 * ratio);
    if (tend.invasion > 0.34 && smart) s -= 6; // el rival suele invadir: conviene conservar defensores
    add({ type: 'invade', soldiers: me.soldiers }, s);
  }

  // ---- Catapultas ----
  if (lim.bombard > 0) {
    const pv = previewCatapults(state, idx, me.catapults);
    const killing = pv.damage[1] >= foe.castleHp;
    let s = killing ? 95 : 26 + 4 * me.catapults + (round > 4 ? 10 : 0);
    if (behind) s += 6;
    add({ type: 'bombard', catapults: me.catapults }, s);
  }

  // ---- Arqueros ----
  if (lim.shoot > 0) {
    let s = 14 + Math.min(30, me.archers / 8);
    if (round <= 2) s -= 10;
    add({ type: 'shoot', archers: me.archers }, s);
  }

  // ---- Compras militares ----
  if (lim.buy.catapult > 0) {
    let s = 34 - (me.catapults * 3) + (round > 3 ? 8 : 0);
    const unit = catapultUnitPrice(state, idx, 0); // el precio crece con las que ya tiene
    if (me.gold < unit * 1.2) s -= 6;
    if (me.catapults >= 8) s -= 10 + (me.catapults - 8) * 3; // con el precio creciente compensa menos acumular
    add({ type: 'buy', item: 'catapult', qty: 1 }, s);
  }
  if (lim.buy.assassin > 0) {
    let s = me.assassins === 0 ? 24 : 6;
    if (foe.guards > 18) s -= 16; // con la curva nueva, más de ~18 guardias dejan el éxito por debajo del 15 %
    add({ type: 'buy', item: 'assassin', qty: 1 }, s);
  }
  if (lim.buy.guard > 0) {
    let s = 8;
    if (foe.assassins > 0) s = 52;
    if (smart && tend.assassin > 0.2) s += 26;
    if (me.guards >= 25) s -= 25; // con más de 25 guardias el asesino rival casi nunca llega al rey
    const qty = clampInt(Math.min(lim.buy.guard, 8), 1, lim.buy.guard);
    add({ type: 'buy', item: 'guard', qty }, s);
  }
  if (lim.buy.bow > 0) {
    let s = 18 + (round <= 6 ? 6 : 0);
    const qty = clampInt(Math.min(lim.buy.bow, Math.floor(me.gold * 0.5 / prices.bow)), 1, lim.buy.bow);
    add({ type: 'buy', item: 'bow', qty }, s);
  }

  // ---- Soldados ----
  if (lim.train > 0) {
    let s = 22 + (round <= 3 ? 8 : 0);
    if (foe.soldiers > me.soldiers * 1.2) s += 22;
    if (smart && tend.invasion > 0.34) s += 14;
    if (me.soldiers > me.villagers * 0.5) s -= 24;
    if (income < need * 0.5) s -= 12; // no vaciar de aldeanos la economía
    const qty = clampInt(Math.min(lim.train, Math.floor(me.gold * 0.4 / p.economy.trainCost), me.villagers * 0.25), 1, lim.train);
    add({ type: 'train', qty }, s);
  }

  // ---- Fase final: apretar ----
  if (final) {
    for (const c of out) {
      if (['invade', 'bombard', 'shoot', 'infiltrate'].includes(c.action.type)) c.score += 8;
    }
  }
  // ---- Contra un rival pasivo, atacar antes ----
  if (smart && tend.passive && round > 2) {
    for (const c of out) {
      if (['invade', 'bombard', 'shoot'].includes(c.action.type)) c.score += 8;
    }
  }
  return out;
}

/** Elige la acción de la IA para el jugador actual. Siempre devuelve una acción legal. */
export function chooseAction(state, profile = null) {
  const level = state.aiLevel || 'normal';
  const rng = makeRng((state.seed ^ Math.imul(state.turn, 2654435761)) >>> 0);
  const tend = level === 'adaptive' ? profileTendencies(profile) : profileTendencies(null);
  const noise = NOISE[level] ?? NOISE.normal;
  const list = candidates(state, level, tend)
    .filter((c) => validateAction(state, c.action).ok)
    .map((c) => ({ ...c, final: c.score + (rng.next() - 0.5) * 2 * noise * 60 }));
  if (!list.length) return { type: 'pass' };
  list.sort((a, b) => b.final - a.final);
  return list[0].action;
}
