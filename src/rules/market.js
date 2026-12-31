// Mercado: precios que cambian cada turno dentro de límites (RF2, data-model.md · Market).

import { getParams } from './params.js';
import { float } from './rng.js';

const ITEMS = ['food', 'bow', 'catapult', 'guard', 'assassin'];
export const MARKET_ITEMS = ITEMS;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** Calcula los precios a partir de los multiplicadores y del posible efecto temporal. */
export function computePrices(multipliers, priceBoost) {
  const m = getParams().market;
  const factor = priceBoost && priceBoost.turnsLeft > 0 ? priceBoost.factor : 1;
  const prices = {};
  for (const item of ITEMS) {
    prices[item] = Math.max(1, Math.round(m.basePrice[item] * multipliers[item] * factor));
  }
  return prices;
}

export function initialMarket(state) {
  const m = getParams().market;
  const multipliers = {};
  for (const item of ITEMS) {
    multipliers[item] = clamp(1 + float(state, -m.startSpread, m.startSpread), m.multMin, m.multMax);
  }
  return { multipliers, prices: computePrices(multipliers, state.priceBoost), previousPrices: null };
}

/** Variación por turno: paso aleatorio y tirón hacia 1,0, siempre dentro de [multMin, multMax]. */
export function advanceMarket(state) {
  const m = getParams().market;
  const prev = state.market.prices;
  const multipliers = {};
  for (const item of ITEMS) {
    const cur = state.market.multipliers[item];
    const step = float(state, -m.stepRange, m.stepRange);
    const pulled = cur + (1 - cur) * m.reversion + step;
    multipliers[item] = clamp(pulled, m.multMin, m.multMax);
  }
  if (state.priceBoost) {
    state.priceBoost.turnsLeft -= 1;
    if (state.priceBoost.turnsLeft <= 0) state.priceBoost = null;
  }
  state.market = { multipliers, prices: computePrices(multipliers, state.priceBoost), previousPrices: prev };
}

/** Precio de `qty` unidades de `item` (la comida se compra en lotes de foodLot). */
export function totalCost(item, qty, prices) {
  return prices[item] * qty;
}

/** Cantidad de producto que entrega una unidad de compra (comida: lote de 100). */
export function unitYield(item) {
  return item === 'food' ? getParams().market.foodLot : 1;
}

/* ---------- Precio creciente de las catapultas (spec 002, FR-031 a FR-033) ---------- */

/**
 * Precio de la catapulta que se compraría teniendo `extra` más de las que el jugador ya tiene.
 * Es el precio de mercado del turno (igual para ambos jugadores) más un recargo personal.
 */
export function catapultUnitPrice(state, playerIdx, extra = 0) {
  const owned = state.players[playerIdx].catapults + extra;
  const growth = getParams().market.catapultPriceGrowth;
  return Math.max(1, Math.round(state.market.prices.catapult * (1 + growth * owned)));
}

/** Coste de comprar `qty` catapultas: cada una se cobra según las que ya se tengan al comprarla. */
export function catapultCost(state, playerIdx, qty) {
  let total = 0;
  for (let k = 0; k < qty; k++) total += catapultUnitPrice(state, playerIdx, k);
  return total;
}

/** Mayor número de catapultas cuyo coste no supera el oro del jugador. */
export function maxAffordableCatapults(state, playerIdx) {
  const gold = state.players[playerIdx].gold;
  let n = 0, spent = 0;
  for (;;) {
    const next = catapultUnitPrice(state, playerIdx, n);
    if (spent + next > gold) return n;
    spent += next;
    n++;
    if (n > 100000) return n; // salvaguarda; con 10 % de recargo nunca se alcanza
  }
}
