// Flujo de turno: economía, hambruna, precios, fase final y fin por límite de turnos.
// startTurn debe llamarse una vez por turno antes de aceptar acciones.

import { getParams } from './params.js';
import { advanceMarket } from './market.js';
import { rollEvent } from './events.js';
import { finishByPoints } from './scoring.js';
import { goldMult } from './kings.js';
import { roundOf, assertInvariants } from './state.js';
import { fmt } from '../ui/format.js';
import { addEarned, noteGold, noteFood } from './stats.js';
import { int } from './rng.js';
import { computeScore } from './scoring.js';

const STARVATION_ORDER = ['villagers', 'soldiers', 'archers', 'guards', 'assassins'];
export const UNIT_NAME = {
  villagers: 'aldeanos',
  soldiers: 'soldados',
  archers: 'arqueros',
  guards: 'guardias reales',
  assassins: 'asesinos',
  catapults: 'catapultas',
};

/** Consumo de comida por turno de un jugador: peso doble para soldados, arqueros, guardias y asesinos. */
export function foodConsumption(player) {
  const e = getParams().economy;
  let weight = 0;
  for (const [unit, w] of Object.entries(e.foodWeight)) weight += (player[unit] || 0) * w;
  return Math.ceil(weight / e.foodDivisor);
}

/** Oro que generarán los aldeanos del jugador al empezar su turno. */
export function goldIncome(player) {
  return Math.round(player.villagers * getParams().economy.goldPerVillager * goldMult(player));
}

/** ¿Pertenece el turno global a la fase final? */
export function isFinalTurn(state, turn = state.turn) {
  const p = getParams();
  return roundOf(turn) > state.maxTurnsPerPlayer - p.finalPhaseTurns;
}

function starve(player) {
  const e = getParams().economy;
  const pop = STARVATION_ORDER.reduce((s, u) => s + player[u], 0);
  let toKill = Math.min(pop, Math.ceil(pop * e.starvationRate));
  const dead = 0 + toKill;
  for (const unit of STARVATION_ORDER) {
    if (toKill <= 0) break;
    const n = Math.min(player[unit], toKill);
    player[unit] -= n;
    toKill -= n;
  }
  player.stats.starvationDeaths += dead;
  return dead;
}

/** Inicio de turno del jugador actual. Devuelve { state, events }. */
export function startTurn(state) {
  const events = [];
  if (state.phase === 'ended' || state.turnStarted) return { state, events };
  const p = getParams();
  const me = state.players[state.currentPlayer];

  if (state.turn > 1) advanceMarket(state);

  // Fase final (se anuncia una sola vez)
  if (state.phase === 'normal' && isFinalTurn(state)) {
    state.phase = 'final';
    events.push({
      kind: 'phaseChange',
      target: null,
      amount: 0,
      text:
        '⚔️ ¡Comienza la FASE FINAL! Las catapultas hacen un 50 % más de daño, el defensor pierde su ventaja en las invasiones, ' +
        `basta con dejar ${p.finalPhase.invasionThreshold} defensores para que una invasión triunfe y reconstruir cuesta el doble.`,
    });
  }
  if (state.phase === 'final') me.stats.turnsInFinalPhase += 1;

  // Llegan aldeanos nuevos antes de cobrar y de comer, para que cuenten ya en este turno (FR-034)
  const [aMin, aMax] = state.villagerArrival || p.economy.villagerArrival;
  if (aMax > 0) {
    const arrived = int(state, aMin, aMax);
    me.villagers += arrived;
    me.stats.villagersArrived += arrived;
    events.push({ kind: 'arrival', target: me.id, amount: arrived, text: `🧑‍🌾 Llegan ${fmt(arrived)} aldeanos nuevos a ${me.name}.` });
  }

  // Economía: oro de los aldeanos
  const income = goldIncome(me);
  me.gold += income;
  addEarned(me.stats, income);
  noteGold(me.stats, me.gold);
  events.push({ kind: 'gold', target: me.id, amount: income, text: `${me.name} cobra ${fmt(income)} de oro de sus aldeanos.` });

  // Consumo de comida y hambruna
  const need = foodConsumption(me);
  if (me.food >= need) {
    me.food -= need;
    me.stats.foodConsumed += need;
    events.push({ kind: 'food', target: me.id, amount: -need, text: `${me.name} consume ${fmt(need)} de comida.` });
  } else {
    me.stats.foodConsumed += me.food;
    me.food = 0;
    const dead = starve(me);
    events.push({
      kind: 'starvation',
      target: me.id,
      amount: dead,
      text: `¡Hambruna! A ${me.name} le faltan ${fmt(need)} de comida y mueren ${fmt(dead)} de su población.`,
    });
  }

  // Evento aleatorio (cada eventEvery turnos globales; sólo al empezar el turno del primer jugador de la ronda)
  const ev = rollEvent(state);
  if (ev) {
    state.pendingEvent = ev.event;
    events.push(...ev.events);
  } else {
    state.pendingEvent = null;
  }

  noteFood(me.stats, me.food);
  // Instantánea de los puntos en la ronda central (logro «Remontada»); se guarda una sola vez
  const mid = Math.ceil(state.maxTurnsPerPlayer / 2);
  if (!state.midgame && roundOf(state.turn) >= mid) {
    state.midgame = { turn: state.turn, scores: [computeScore(state.players[0]), computeScore(state.players[1])] };
  }
  state.turnStarted = true;
  state.actedThisTurn = false;
  state.turnStartEvents = events;
  assertInvariants(state);
  return { state, events };
}

/** Pasa el turno al otro jugador y comprueba el límite de turnos. */
export function endTurn(state) {
  if (state.phase === 'ended') return state;
  if (state.turn >= 2 * state.maxTurnsPerPlayer) {
    finishByPoints(state);
    return state;
  }
  state.turn += 1;
  state.currentPlayer = 1 - state.currentPlayer;
  state.actedThisTurn = false;
  state.turnStarted = false;
  state.turnStartEvents = [];
  return state;
}
