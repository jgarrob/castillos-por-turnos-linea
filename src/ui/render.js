// Pinta el estado de ambos castillos a la vez (información total, FR-017).

import { h } from './dom.js';
import { fmt } from './format.js';
import { castleSVG, UNIT_ICON } from '../../assets/art.js';
import { KING_INFO } from '../rules/kings.js';
import { computeScore } from '../rules/scoring.js';
import { foodConsumption, goldIncome } from '../rules/turn.js';
import { getParams } from '../rules/params.js';

const ROWS = [
  ['villagers', 'Aldeanos'],
  ['soldiers', 'Soldados'],
  ['archers', 'Arqueros'],
  ['catapults', 'Catapultas'],
  ['guards', 'Guardias reales'],
  ['assassins', 'Asesinos'],
];

function stat(icon, label, value, extra = '', cls = '') {
  return h('div', { class: `stat ${cls}` }, h('span', { class: 'stat-icon' }, icon), h('span', { class: 'stat-label' }, label), h('span', { class: 'stat-value', title: extra }, value));
}

export function playerPanel(state, idx) {
  const p = state.players[idx];
  const active = state.currentPlayer === idx && state.phase !== 'ended';
  const frac = p.castleHp / p.castleMaxHp;
  const need = foodConsumption(p);
  const turnsFood = need > 0 ? p.food / need : Infinity;
  const king = KING_INFO[p.king];
  const side = idx === 0 ? 'blue' : 'red';
  const color = idx === 0 ? '#4a86e0' : '#d8514a';
  const art = h('div', { class: 'castle-art', html: castleSVG(frac, color) });
  if (!p.kingAlive) art.classList.add('king-dead');

  return h(
    'section',
    { class: `panel player-panel ${side} ${active ? 'active' : ''}`, dataset: { player: idx } },
    h('header', { class: 'player-head' },
      h('h2', {}, p.name, p.isAI ? h('span', { class: 'tag' }, 'IA') : null, active ? h('span', { class: 'turn-badge' }, 'Su turno') : null),
      h('div', { class: 'score', title: 'Puntos para el final por turnos' }, `★ ${fmt(computeScore(p))} puntos`)),
    art,
    h('div', { class: 'hp-bar', title: `${fmt(p.castleHp)} / ${fmt(p.castleMaxHp)}` },
      h('div', { class: `hp-fill ${frac < 0.33 ? 'low' : frac < 0.66 ? 'mid' : ''}`, style: { width: `${Math.max(0, frac * 100)}%` } }),
      h('span', { class: 'hp-text' }, `${UNIT_ICON.hp} ${fmt(p.castleHp)} / ${fmt(p.castleMaxHp)}`)),
    h('div', { class: 'king-line' }, h('strong', {}, `${p.kingAlive ? '👑' : '💀'} ${king ? king.name : 'Rey'}`), king ? h('small', {}, king.desc) : null),
    h('div', { class: 'stats-grid' },
      stat(UNIT_ICON.gold, 'Oro', fmt(p.gold), `+${fmt(goldIncome(p))} por turno`),
      stat(UNIT_ICON.food, 'Comida', fmt(p.food), `consumo ${fmt(need)} por turno`, turnsFood < 2 ? 'warn' : ''),
      ...ROWS.map(([f, label]) => stat(UNIT_ICON[f], label, fmt(p[f])))),
    h('div', { class: 'income-line' },
      `+${fmt(goldIncome(p))} 🪙/turno · −${fmt(need)} 🍞/turno · +${fmt(getParams().economy.villagerArrival[0])}–${fmt(getParams().economy.villagerArrival[1])} 🧑‍🌾/turno`,
      turnsFood < 2 ? h('span', { class: 'warn-text' }, ' ⚠ ¡hambruna inminente!') : null)
  );
}

export function turnBar(state) {
  const p = getParams();
  const round = Math.floor((state.turn - 1) / 2) + 1;
  const total = state.maxTurnsPerPlayer;
  const left = Math.max(0, total - round);
  const finalNow = state.phase === 'final';
  return h('div', { class: `turn-bar ${finalNow ? 'final' : ''}` },
    h('span', {}, `Ronda ${round} / ${total}`),
    h('span', { class: 'sep' }, '•'),
    h('span', {}, state.phase === 'ended' ? 'Partida terminada' : `Turno de ${state.players[state.currentPlayer].name}`),
    h('span', { class: 'sep' }, '•'),
    finalNow
      ? h('span', { class: 'final-tag' }, '⚔️ FASE FINAL')
      : h('span', {}, left > p.finalPhaseTurns ? `Fase final en ${left - p.finalPhaseTurns} rondas` : 'Fase final inminente'));
}
