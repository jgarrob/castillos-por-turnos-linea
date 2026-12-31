// Selección de rey antes de la partida (FR-026).

import { h } from './dom.js';
import { KING_INFO } from '../rules/kings.js';
import { KING_ICON } from '../../assets/art.js';

import { KING_IDS } from '../rules/kings.js';
const IDS = KING_IDS;

export function kingSelectView({ names, isAI, onDone, onBack }) {
  const picks = [null, null];
  let who = 0;
  const root = h('div', { class: 'screen center' });

  function draw() {
    const label = who === 0 ? names[0] : names[1];
    root.replaceChildren(
      h('div', { class: 'panel kings' },
        h('h2', {}, `Elige el rey de ${label}`),
        h('p', { class: 'hint' }, 'Cada rey tiene una habilidad pasiva distinta. Ambos jugadores ven la elección del otro.'),
        h('div', { class: 'king-cards' },
          IDS.map((id) => h('button', { class: `king-card ${picks[who] === id ? 'sel' : ''}`, onclick: () => { picks[who] = id; draw(); } },
            h('div', { class: 'king-icon' }, KING_ICON[id]),
            h('strong', {}, KING_INFO[id].name),
            h('small', {}, KING_INFO[id].desc)))),
        h('div', { class: 'row-buttons' },
          h('button', { class: 'btn', onclick: () => (who === 0 ? onBack() : ((who = 0), draw())) }, '← Atrás'),
          h('button', { class: 'btn primary', disabled: !picks[who], onclick: () => {
            if (who === 0) {
              who = 1;
              if (isAI) { picks[1] = null; onDone([picks[0], null]); return; }
              draw();
            } else onDone([picks[0], picks[1]]);
          } }, who === 0 && !isAI ? 'Siguiente jugador →' : 'Empezar partida'))));
  }
  draw();
  return root;
}
