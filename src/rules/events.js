// Eventos aleatorios (FR-024, research §14.1). Efectos simétricos o a favor del rezagado.

import { getParams } from './params.js';
import { int } from './rng.js';
import { fmt } from '../ui/format.js';
import { computeScore } from './scoring.js';
import { computePrices } from './market.js';

export const EVENT_IDS = ['harvest', 'plague', 'merchant', 'bonanza', 'desertion'];

export const EVENT_INFO = {
  harvest: { name: 'Cosecha abundante', icon: '🌾' },
  plague: { name: 'Peste', icon: '☠️' },
  merchant: { name: 'Mercader ambulante', icon: '🧳' },
  bonanza: { name: 'Año de bonanza', icon: '💰' },
  desertion: { name: 'Deserción', icon: '🏃' },
};

/** Sortea y aplica un evento. Devuelve { event, events[] } o null si no toca. */
export function rollEvent(state) {
  const p = getParams();
  if (!p.events.enabled) return null;
  if (state.turn % p.eventEvery !== 0) return null;
  const id = EVENT_IDS[int(state, 0, EVENT_IDS.length - 1)];
  const e = p.events;
  const events = [];
  const effects = [];
  const players = state.players;
  const push = (target, kind, amount, text) => {
    events.push({ kind, target, amount, text });
    effects.push({ target, amount, text });
  };
  let headline = '';

  if (id === 'harvest') {
    headline = `Cosecha abundante: ambos reinos reciben ${fmt(e.harvestFood)} de comida.`;
    for (const pl of players) {
      pl.food += e.harvestFood;
      push(pl.id, 'food', e.harvestFood, `${pl.name} recibe ${fmt(e.harvestFood)} de comida.`);
    }
  } else if (id === 'plague') {
    headline = `Peste: mueren el ${Math.round(e.plagueRate * 100)} % de los aldeanos de ambos reinos.`;
    for (const pl of players) {
      const dead = Math.min(pl.villagers, Math.ceil(pl.villagers * e.plagueRate));
      pl.villagers -= dead;
      push(pl.id, 'casualties', dead, `${pl.name} pierde ${fmt(dead)} aldeanos por la peste.`);
    }
  } else if (id === 'merchant') {
    headline = `Mercader ambulante: los precios bajan un ${Math.round((1 - e.merchantFactor) * 100)} % durante ${e.merchantTurns} turnos.`;
    state.priceBoost = { turnsLeft: e.merchantTurns, factor: e.merchantFactor };
    state.market.prices = computePrices(state.market.multipliers, state.priceBoost);
    events.push({ kind: 'randomEvent', target: null, amount: 0, text: headline });
  } else if (id === 'bonanza') {
    const a = computeScore(players[0]);
    const b = computeScore(players[1]);
    if (a === b) {
      headline = 'Año de bonanza: los reinos están igualados y nadie recibe el premio.';
      events.push({ kind: 'randomEvent', target: null, amount: 0, text: headline });
    } else {
      const lagging = players[a < b ? 0 : 1];
      const gold = Math.round((lagging.villagers / 10) * e.bonanzaGoldPer10Villagers);
      lagging.gold += gold;
      headline = `Año de bonanza: ${lagging.name}, que va por detrás, recibe ${fmt(gold)} de oro.`;
      push(lagging.id, 'gold', gold, headline);
    }
  } else if (id === 'desertion') {
    const a = players[0].soldiers;
    const b = players[1].soldiers;
    if (a === b) {
      headline = 'Deserción: ambos ejércitos tienen los mismos soldados y nadie deserta.';
      events.push({ kind: 'randomEvent', target: null, amount: 0, text: headline });
    } else {
      const big = players[a > b ? 0 : 1];
      const dead = Math.min(big.soldiers, Math.ceil(big.soldiers * e.desertionRate));
      big.soldiers -= dead;
      headline = `Deserción: ${big.name}, con el mayor ejército, pierde ${fmt(dead)} soldados.`;
      push(big.id, 'casualties', dead, headline);
    }
  }

  const event = { id, turn: state.turn, text: headline, effects };
  // El titular lleva un icono; si algún efecto ya dice lo mismo (sin el icono), no se repite
  const sinIcono = (t) => String(t).replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '').trim();
  const titular = { kind: 'randomEvent', target: null, amount: 0, text: `${EVENT_INFO[id].icon} ${headline}` };
  const repetido = events.some((ev) => sinIcono(ev.text) === sinIcono(titular.text));
  const unique = repetido ? events : [titular, ...events];
  return { event, events: unique };
}
