// Huella determinista del estado de la partida (spec 003, contrato rules-engine.md).
// Los dos navegadores calculan la huella tras cada acción y se la comparan: si difieren, la partida se
// detiene. Solo incluye lo que afecta al juego (nunca registros ni textos).

import { createGame } from './state.js';
import { applyAction, endTurn } from './actions.js';
import { startTurn } from './turn.js';

const FIELDS = ['castleHp', 'castleMaxHp', 'kingAlive', 'king', 'gold', 'food', 'villagers', 'soldiers', 'archers', 'catapults', 'guards', 'assassins'];

/** Serialización canónica: orden fijo y solo enteros y textos cortos. */
function canonical(state) {
  const parts = [
    'v1', state.turn, state.currentPlayer, state.phase, state.rngState >>> 0, state.mode,
    state.actedThisTurn ? 1 : 0, state.turnStarted ? 1 : 0,
  ];
  for (const p of state.players) for (const f of FIELDS) parts.push(typeof p[f] === 'boolean' ? (p[f] ? 1 : 0) : p[f]);
  const m = state.market ? state.market.prices : {};
  for (const k of ['food', 'bow', 'catapult', 'guard', 'assassin']) parts.push(m[k] ?? 0);
  const b = state.priceBoost;
  parts.push(b ? b.turnsLeft : 0);
  const r = state.result;
  parts.push(r ? `${r.winner}:${r.reason}` : '-');
  return parts.join('|');
}

/** Hash de 53 bits (cyrb53) sobre la serialización canónica. Devuelve 14 caracteres hexadecimales. */
export function hash53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return n.toString(16).padStart(14, '0');
}

export function fingerprint(state) {
  return hash53(canonical(state));
}

/**
 * Reconstruye el estado aplicando una lista de acciones `{ ...acción, player }` con applyAction + endTurn.
 * Es lo que usa la reconexión (spec 003 FR-012).
 */
export function replayActions(initialOptions, actions, { eager = false } = {}) {
  const state = createGame({ ...initialOptions });
  if (eager) startTurn(state); // las partidas en línea arrancan cada turno en cuanto empieza
  for (const a of actions) {
    const res = applyAction(state, { ...a });
    if (!res.ok) throw new Error(`Acción inválida al reconstruir: ${res.reason}`);
    if (state.phase !== 'ended') {
      endTurn(state);
      if (eager && state.phase !== 'ended') startTurn(state);
    }
  }
  return state;
}
