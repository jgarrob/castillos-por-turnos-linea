// Repetición de partida (FR-025): el motor es determinista, así que basta con las opciones
// iniciales (con la semilla) y la lista de acciones para reconstruir todos los estados.

import { createGame, cloneState } from './state.js';
import { applyAction, endTurn } from './actions.js';

/** Devuelve la lista de estados: [inicial, tras acción 1, tras acción 2, ...]. */
export function replay(initialOptions, log) {
  const state = createGame({ ...initialOptions });
  const states = [cloneState(state)];
  for (const entry of log) {
    const res = applyAction(state, { ...entry.action, player: entry.player });
    if (!res.ok) throw new Error(`La repetición falló en el turno ${entry.turn} (jugador ${entry.player + 1}, acción ${JSON.stringify(entry.action)}): ${res.reason}`);
    if (state.phase !== 'ended') endTurn(state);
    states.push(cloneState(state));
  }
  return states;
}
