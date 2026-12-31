// Panel del mercado, reclutamiento y reconstrucción (acciones buy, train y repair).

import { h, toInt } from './dom.js';
import { fmt, fmtDec } from './format.js';
import { limits, BUY_ITEMS, foodPurchasePreview } from '../rules/actions.js';
import { catapultUnitPrice, catapultCost } from '../rules/market.js';
import { getParams } from '../rules/params.js';
import { UNIT_ICON } from '../../assets/art.js';

const INFO = {
  food: { icon: UNIT_ICON.food, name: 'Comida', unit: 'por 100 de comida', note: 'Alimenta a tu población cada turno. Eliges cuánta comida quieres, de 100 en 100.' },
  bow: { icon: UNIT_ICON.archers, name: 'Arcos', unit: 'unidad', note: 'Cada arco convierte a un aldeano en arquero.' },
  catapult: { icon: UNIT_ICON.catapults, name: 'Catapulta', unit: 'unidad', note: 'Mucho daño al castillo. Sin límite de unidades, pero cada una cuesta más cuantas más tengas.' },
  guard: { icon: UNIT_ICON.guards, name: 'Guardia real', unit: 'unidad', note: 'Protege al rey de los asesinos.' },
  assassin: { icon: UNIT_ICON.assassins, name: 'Asesino', unit: 'unidad', note: 'Intenta matar al rey enemigo.' },
};

function arrow(now, prev) {
  if (prev == null || now === prev) return h('span', { class: 'trend flat' }, '＝');
  return now > prev ? h('span', { class: 'trend up', title: `antes ${fmt(prev)}` }, '▲') : h('span', { class: 'trend down', title: `antes ${fmt(prev)}` }, '▼');
}

export function marketPanel(state, onAction, locked) {
  const me = state.players[state.currentPlayer];
  const lim = limits(state);
  const prices = state.market.prices;
  const prev = state.market.previousPrices;
  const p = getParams();

  const rows = BUY_ITEMS.map((item) => {
    if (item === 'food') return foodRow();
    if (item === 'catapult') return catapultRow();
    const max = lim.buy[item];
    const input = h('input', { type: 'number', min: 1, max: Math.max(1, max), value: Math.min(1, max) || 1, class: 'qty', 'aria-label': `Cantidad de ${INFO[item].name}` });
    const cost = h('span', { class: 'cost' });
    const btn = h('button', { class: 'btn', disabled: locked || max < 1, title: max < 1 ? 'No puedes comprar ahora' : '' }, 'Comprar');
    const upd = () => {
      const q = toInt(input.value, 1, Math.max(1, max));
      cost.textContent = `${fmt(q * prices[item])} 🪙`;
    };
    input.addEventListener('input', upd);
    upd();
    btn.addEventListener('click', () => onAction({ type: 'buy', item, qty: toInt(input.value, 1, Math.max(1, max)) }));
    const maxBtn = h('button', { class: 'btn mini', disabled: locked || max < 1, onclick: () => { input.value = max; upd(); } }, 'Máx');
    return h('div', { class: 'market-row' },
      h('div', { class: 'item' }, h('span', { class: 'item-icon' }, INFO[item].icon),
        h('div', {}, h('strong', {}, INFO[item].name), h('small', {}, INFO[item].note))),
      h('div', { class: 'price' }, `${fmt(prices[item])} 🪙`, arrow(prices[item], prev && prev[item]), h('small', {}, INFO[item].unit)),
      h('div', { class: 'buy' }, input, maxBtn, cost, btn),
      h('div', { class: 'max-note' }, `máx. ${fmt(max)}`));
  });

  /** Comida: la cantidad es en unidades de comida y se muestra exactamente lo que se recibe (FR-004 a FR-007). */
  function foodRow() {
    const lot = p.market.foodLot;
    const maxLots = lim.buy.food;
    const input = h('input', { type: 'number', min: lot, max: Math.max(lot, maxLots * lot), step: lot, value: Math.min(maxLots, 5) * lot || lot, class: 'qty', 'aria-label': 'Comida que quieres comprar' });
    const preview = h('div', { class: 'preview food-preview', 'aria-live': 'polite' });
    const cost = h('span', { class: 'cost' });
    const need = foodNeed();
    const refresh = () => {
      const lots = Math.min(Math.max(1, Math.round(toInt(input.value, lot, maxLots * lot) / lot)), Math.max(1, maxLots));
      const units = lots * lot;
      const pv = foodPurchasePreview(state, units);
      cost.textContent = pv ? `${fmt(pv.gold)} 🪙` : '';
      const lines = [];
      if (maxLots < 1) lines.push(h('div', { class: 'food-warn' }, 'No tienes oro para comprar comida.'));
      else if (pv) {
        lines.push(h('div', {}, '🍞 Recibirás ', h('b', {}, fmt(pv.food)), ' de comida por ', h('b', {}, `${fmt(pv.gold)} 🪙`), '.'));
        if (pv.turnsCovered == null) lines.push(h('div', {}, 'Tu población no consume comida: no hace falta comprar más.'));
        else {
          lines.push(h('div', {}, `Alimenta a tu población ${fmtDec(pv.turnsCovered)} turnos (consume ${fmt(pv.consumption)} por turno). Con lo que ya tienes, tendrás comida para `, h('b', {}, `${fmtDec(pv.turnsTotal)} turnos`), '.'));
          if (pv.starvesNow && pv.starvesNext) lines.push(h('div', { class: 'food-warn' }, '⚠ Con esta cantidad seguirás sin cubrir el próximo turno: habrá hambruna.'));
          else if (pv.starvesNow) lines.push(h('div', { class: 'food-ok' }, '✔ Esta compra evita la hambruna del próximo turno.'));
        }
      }
      preview.replaceChildren(...lines);
      return units;
    };
    function foodNeed() { return lim.buy.food; }
    input.addEventListener('input', refresh);
    const maxBtn = h('button', { class: 'btn mini', disabled: locked || maxLots < 1, onclick: () => { input.value = maxLots * lot; refresh(); } }, 'Máx');
    const btn = h('button', { class: 'btn', disabled: locked || maxLots < 1, title: maxLots < 1 ? 'No puedes comprar ahora' : '' }, 'Comprar');
    btn.addEventListener('click', () => { const units = refresh(); onAction({ type: 'buy', item: 'food', qty: units / lot }); });
    refresh();
    return h('div', { class: 'market-row' },
      h('div', { class: 'item' }, h('span', { class: 'item-icon' }, INFO.food.icon),
        h('div', {}, h('strong', {}, INFO.food.name), h('small', {}, INFO.food.note))),
      h('div', { class: 'price' }, `${fmt(prices.food)} 🪙`, arrow(prices.food, prev && prev.food), h('small', {}, INFO.food.unit)),
      h('div', { class: 'buy' }, input, maxBtn, cost, btn),
      h('div', { class: 'max-note' }, `máx. ${fmt(maxLots * lot)} de comida`),
      preview);
  }

  /** Catapultas: precio de la siguiente según las que ya se tienen (FR-031 y FR-032). */
  function catapultRow() {
    const idx = state.currentPlayer;
    const max = lim.buy.catapult;
    const input = h('input', { type: 'number', min: 1, max: Math.max(1, max), value: Math.min(1, max) || 1, class: 'qty', 'aria-label': 'Cantidad de catapultas' });
    const cost = h('span', { class: 'cost' });
    const growth = Math.round(p.market.catapultPriceGrowth * 100);
    const refresh = () => {
      const q = toInt(input.value, 1, Math.max(1, max));
      cost.textContent = `${fmt(catapultCost(state, idx, q))} 🪙`;
      return q;
    };
    input.addEventListener('input', refresh);
    refresh();
    const maxBtn = h('button', { class: 'btn mini', disabled: locked || max < 1, onclick: () => { input.value = max; refresh(); } }, 'Máx');
    const btn = h('button', { class: 'btn', disabled: locked || max < 1, title: max < 1 ? 'No puedes comprar ahora' : '' }, 'Comprar');
    btn.addEventListener('click', () => onAction({ type: 'buy', item: 'catapult', qty: refresh() }));
    return h('div', { class: 'market-row' },
      h('div', { class: 'item' }, h('span', { class: 'item-icon' }, INFO.catapult.icon),
        h('div', {}, h('strong', {}, INFO.catapult.name), h('small', {}, `Mucho daño al castillo. Sin límite de unidades, pero cada una cuesta un ${growth} % más por cada catapulta que ya tienes (ahora tienes ${fmt(me.catapults)}).`))),
      h('div', { class: 'price' }, `${fmt(catapultUnitPrice(state, idx, 0))} 🪙`, arrow(prices.catapult, prev && prev.catapult), h('small', {}, `la siguiente (mercado: ${fmt(prices.catapult)})`)),
      h('div', { class: 'buy' }, input, maxBtn, cost, btn),
      h('div', { class: 'max-note' }, `máx. ${fmt(max)} con tu oro`));
  }

  // Reclutar soldados
  const trainIn = h('input', { type: 'number', min: 1, max: Math.max(1, lim.train), value: Math.min(100, lim.train) || 1, class: 'qty' });
  const trainCost = h('span', { class: 'cost' });
  const updT = () => (trainCost.textContent = `${fmt(toInt(trainIn.value, 1, Math.max(1, lim.train)) * p.economy.trainCost)} 🪙`);
  trainIn.addEventListener('input', updT);
  updT();

  // Reconstruir castillo
  const missing = me.castleMaxHp - me.castleHp;
  const repIn = h('input', { type: 'number', min: 1, max: Math.max(1, lim.repairGold), value: Math.min(lim.repairGold, 1000) || 1, class: 'qty' });
  const repHp = h('span', { class: 'cost' });
  const updR = () => {
    const g = toInt(repIn.value, 1, Math.max(1, lim.repairGold));
    repHp.textContent = `+${fmt(Math.min(missing, Math.floor(g / lim.repairUnitCost + 1e-9)))} ❤️`;
  };
  repIn.addEventListener('input', updR);
  updR();

  return h('div', { class: 'action-tab' },
    h('p', { class: 'hint' }, `Una compra es de un solo tipo de artículo y en la cantidad que puedas pagar. Tienes ${fmt(me.gold)} 🪙.`),
    ...rows,
    h('div', { class: 'market-row' },
      h('div', { class: 'item' }, h('span', { class: 'item-icon' }, '🛡️'),
        h('div', {}, h('strong', {}, 'Reclutar soldados'), h('small', {}, 'Convierte aldeanos en soldados. Menos aldeanos, menos oro por turno.'))),
      h('div', { class: 'price' }, `${p.economy.trainCost} 🪙`, h('small', {}, 'por soldado')),
      h('div', { class: 'buy' }, trainIn, h('button', { class: 'btn mini', disabled: locked || lim.train < 1, onclick: () => { trainIn.value = lim.train; updT(); } }, 'Máx'), trainCost,
        h('button', { class: 'btn', disabled: locked || lim.train < 1, onclick: () => onAction({ type: 'train', qty: toInt(trainIn.value, 1, Math.max(1, lim.train)) }) }, 'Reclutar')),
      h('div', { class: 'max-note' }, `máx. ${fmt(lim.train)}`)),
    h('div', { class: 'market-row' },
      h('div', { class: 'item' }, h('span', { class: 'item-icon' }, '🔧'),
        h('div', {}, h('strong', {}, 'Reconstruir castillo'), h('small', {}, missing > 0 ? `Faltan ${fmt(missing)} ❤️. Cuesta ${fmtDec(lim.repairUnitCost)} 🪙 por punto${state.phase === 'final' ? ' (fase final: doble)' : ''}.` : 'Tu castillo está intacto.'))),
      h('div', { class: 'price' }, `${fmtDec(lim.repairUnitCost)} 🪙`, h('small', {}, 'por punto')),
      h('div', { class: 'buy' }, repIn, h('button', { class: 'btn mini', disabled: locked || lim.repairGold < 1, onclick: () => { repIn.value = lim.repairGold; updR(); } }, 'Máx'), repHp,
        h('button', { class: 'btn', disabled: locked || lim.repairGold < 1, onclick: () => onAction({ type: 'repair', gold: toInt(repIn.value, 1, Math.max(1, lim.repairGold)) }) }, 'Reconstruir')),
      h('div', { class: 'max-note' }, missing > 0 ? `máx. ${fmt(lim.repairGold)} 🪙` : '')));
}
