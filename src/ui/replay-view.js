// Visor de repetición turno a turno (FR-025). Reconstruye la partida con replay().

import { h } from './dom.js';
import { fmt } from './format.js';
import { replay } from '../rules/replay.js';
import { replayActions } from '../rules/fingerprint.js';
import { cloneState } from '../rules/state.js';
import { playerPanel, turnBar } from './render.js';

export function replayView({ state, onClose, eager = false }) {
  let states;
  try {
    states = eager ? replayOnline(state) : replay(state.options, state.log);
  } catch (e) {
    return h('div', { class: 'screen center' }, h('div', { class: 'panel' }, h('h2', {}, 'No se pudo reconstruir la partida'), h('p', {}, String(e.message)), h('button', { class: 'btn', onclick: onClose }, 'Volver')));
  }
  let i = states.length - 1;
  const root = h('div', { class: 'screen replay' });

  function draw() {
    const s = states[i];
    const entry = i > 0 ? state.log[i - 1] : null;
    root.replaceChildren(
      h('div', { class: 'replay-head' }, h('h2', {}, '🎞️ Repetición de la partida'),
        h('div', { class: 'row-buttons' },
          h('button', { class: 'btn', onclick: onClose }, 'Cerrar'),
          h('button', { class: 'btn', disabled: i === 0, onclick: () => { i = 0; draw(); } }, '⏮'),
          h('button', { class: 'btn', disabled: i === 0, onclick: () => { i--; draw(); } }, '◀'),
          h('span', { class: 'replay-pos' }, `${i} / ${states.length - 1}`),
          h('button', { class: 'btn', disabled: i === states.length - 1, onclick: () => { i++; draw(); } }, '▶'),
          h('button', { class: 'btn', disabled: i === states.length - 1, onclick: () => { i = states.length - 1; draw(); } }, '⏭'))),
      h('div', { class: 'panel replay-event' },
        entry
          ? [h('strong', {}, `Turno ${entry.turn} · ${state.players[entry.player].name}`), h('ul', {}, [...(entry.startEvents || []).filter((e) => ['randomEvent', 'phaseChange', 'starvation'].includes(e.kind)).map((e) => h('li', {}, e.text)), ...entry.events.map((e) => h('li', {}, e.text))])]
          : h('em', {}, 'Estado inicial de la partida')),
      h('div', { class: 'players' }, playerPanel(s, 0), playerPanel(s, 1)));
  }
  draw();
  return root;
}


/** Repetición de una partida en línea: se aplica cada acción y se arranca el turno siguiente, igual que en vivo. */
function replayOnline(state) {
  const acciones = state.log.map((l) => ({ ...l.action, player: l.player }));
  const estados = [];
  for (let i = 0; i <= acciones.length; i++) estados.push(cloneState(replayActions(state.options, acciones.slice(0, i), { eager: true })));
  return estados;
}
