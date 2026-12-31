// Panel de ataques con vista previa del azar (FR-029) y vista de los duelos de la infiltración.

import { h, toInt } from './dom.js';
import { fmt, pct } from './format.js';
import { limits } from '../rules/actions.js';
import { previewInvasion, previewArchers, previewCatapults, previewInfiltration } from '../rules/combat.js';
import { getParams } from '../rules/params.js';
import { UNIT_ICON } from '../../assets/art.js';

const range = (r) => (r[0] === r[1] ? fmt(r[0]) : `${fmt(r[0])} – ${fmt(r[1])}`);

/** Línea de daño colateral: probabilidad de que caiga al menos uno y número esperado (FR-030). */
function collateralLine(c) {
  const parts = [];
  const one = (label, v) => {
    if (!v || v.perUnit <= 0) return;
    const exp = v.expected < 0.1 ? '<0,1' : String(Math.round(v.expected * 10) / 10).replace('.', ',');
    parts.push(`${label}: ${pct(v.chance)} de que caiga alguno (≈ ${exp})`);
  };
  one('Guardias', c.guards); one('Asesinos', c.assassins); one('Catapultas', c.catapults);
  return h('div', { class: 'collateral' }, '🎯 Daño colateral posible → ', parts.length ? parts.join(' · ') : 'ninguno (el rival no tiene esas unidades)');
}

function row({ icon, title, note, max, def, preview, label, field, onGo, locked, extra }) {
  const input = h('input', { type: 'number', min: 1, max: Math.max(1, max), value: Math.min(def, max) || 1, class: 'qty' });
  const prev = h('div', { class: 'preview' });
  const refresh = () => {
    const n = toInt(input.value, 1, Math.max(1, max));
    prev.replaceChildren(...preview(n));
  };
  input.addEventListener('input', refresh);
  refresh();
  const go = h('button', { class: 'btn danger', disabled: locked || max < 1, onclick: () => onGo(toInt(input.value, 1, Math.max(1, max))) }, label);
  return h('div', { class: 'attack-row' },
    h('div', { class: 'item' }, h('span', { class: 'item-icon' }, icon), h('div', {}, h('strong', {}, title), h('small', {}, note))),
    h('div', { class: 'buy' }, field ? input : null, field ? h('button', { class: 'btn mini', disabled: locked || max < 1, onclick: () => { input.value = max; refresh(); } }, 'Todos') : null, go),
    h('div', { class: 'max-note' }, max < 1 ? 'No tienes unidades para este ataque.' : `Disponibles: ${fmt(max)}`),
    prev, extra || null);
}

export function attackPanel(state, onAction, locked) {
  const idx = state.currentPlayer;
  const me = state.players[idx];
  const foe = state.players[1 - idx];
  const lim = limits(state);
  const p = getParams();

  const invade = row({
    icon: UNIT_ICON.soldiers, title: 'Invadir con soldados', field: true, max: lim.invade, def: lim.invade, label: 'Invadir',
    note: `Tus soldados atacan a los ${fmt(foe.soldiers)} defensores. Si los superas y quedan ${fmt(previewInvasion(state, idx, Math.max(1, me.soldiers)).threshold)} o menos, conquistas el castillo.`,
    locked, onGo: (n) => onAction({ type: 'invade', soldiers: n }),
    preview: (n) => {
      const pv = previewInvasion(state, idx, n);
      return [
        h('div', {}, `Tus bajas: `, h('b', {}, range(pv.lossA)), ` · Bajas enemigas: `, h('b', {}, range(pv.lossD))),
        h('div', { class: `chance ${pv.successChance > 0.6 ? 'good' : pv.successChance > 0.15 ? 'mid' : 'bad'}` }, `Probabilidad de conquistar: ${pct(pv.successChance)}`),
      ];
    },
  });

  const shoot = row({
    icon: UNIT_ICON.archers, title: 'Disparar con arqueros', field: true, max: lim.shoot, def: lim.shoot, label: 'Disparar',
    note: 'Causan bajas sobre todo entre los aldeanos enemigos (la mitad que antes) y muy pocas entre los soldados. Con pequeña probabilidad también matan guardias y asesinos.',
    locked, onGo: (n) => onAction({ type: 'shoot', archers: n }),
    preview: (n) => {
      const pv = previewArchers(state, idx, n);
      return [
        h('div', {}, 'Bajas esperadas: ', h('b', {}, range(pv.casualties)), ` (aldeanos ${range(pv.byUnit.villagers)}, soldados ${range(pv.byUnit.soldiers)}, arqueros ${range(pv.byUnit.archers)})`),
        collateralLine(pv.collateral),
      ];
    },
  });

  const bombard = row({
    icon: UNIT_ICON.catapults, title: 'Bombardear con catapultas', field: true, max: lim.bombard, def: lim.bombard, label: 'Bombardear',
    note: `Gran daño al castillo (${fmt(foe.castleHp)} ❤️ restantes) y algunas bajas.${state.phase === 'final' ? ' ¡Fase final: +50 % de daño!' : ''}`,
    locked, onGo: (n) => onAction({ type: 'bombard', catapults: n }),
    preview: (n) => {
      const pv = previewCatapults(state, idx, n);
      return [
        h('div', {}, 'Daño al castillo: ', h('b', {}, range(pv.damage)), ` · Bajas de población: ${fmt(pv.casualties)}`),
        collateralLine(pv.collateral),
      ];
    },
  });

  const pvI = previewInfiltration(state, idx);
  const infiltrate = h('div', { class: 'attack-row' },
    h('div', { class: 'item' }, h('span', { class: 'item-icon' }, UNIT_ICON.assassins),
      h('div', {}, h('strong', {}, 'Infiltrar un asesino'), h('small', {}, `Debe superar uno a uno a los ${fmt(foe.guards)} guardias reales de ${foe.name}. Si llega al rey, ganas.`))),
    h('div', { class: 'buy' }, h('button', { class: 'btn danger', disabled: locked || lim.infiltrate < 1, onclick: () => onAction({ type: 'infiltrate' }) }, 'Infiltrar')),
    h('div', { class: 'max-note' }, lim.infiltrate < 1 ? 'No tienes ningún asesino.' : `Asesinos disponibles: ${fmt(me.assassins)} (se envía 1)`),
    h('div', { class: 'preview' },
      h('div', {}, 'Cada duelo: ', h('b', {}, `${pct(pvI.odds.kill)} mata al guardia`), ' · ', h('b', {}, `${pct(pvI.odds.evade)} lo evade`), ' · ', h('b', {}, `${pct(pvI.odds.die)} muere`), ' (cuantos más guardias, más probabilidad de morir)'),
      h('div', { class: `chance ${pvI.successChance > 0.5 ? 'good' : pvI.successChance > 0.15 ? 'mid' : 'bad'}` }, `Probabilidad de llegar hasta el rey: ${pct(pvI.successChance)}`)));

  return h('div', { class: 'action-tab' },
    h('p', { class: 'hint' }, 'Solo puedes hacer un tipo de ataque por turno. Tus unidades no se agotan: el coste de atacar son las bajas.'),
    invade, shoot, bombard, infiltrate);
}

/** Recorrido de los duelos de una infiltración, para mostrarlo en el registro. */
export function duelsView(events) {
  const duels = events.filter((e) => e.kind === 'duel');
  if (!duels.length) return null;
  const icon = { killed: '⚔️', evaded: '💨', died: '☠️' };
  return h('div', { class: 'duel-path' }, duels.map((d) => h('span', { class: `duel ${d.result}`, title: d.text }, icon[d.result])));
}
