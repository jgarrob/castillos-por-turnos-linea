// Creación del estado de la partida y comprobación de invariantes (data-model.md).
// El estado es un objeto simple y serializable (sin funciones).

import { getParams } from './params.js';
import { int, seedToState } from './rng.js';
import { createStats } from './stats.js';
import { initialMarket } from './market.js';

export const UNIT_FIELDS = ['villagers', 'soldiers', 'archers', 'catapults', 'guards', 'assassins'];
export const KINGS = ['treasurer', 'sage', 'archer', 'besieger'];

/** Cualquier rey desconocido o retirado (por ejemplo 'warrior') se trata como El Tesorero. */
export function normalizeKing(king) {
  return KINGS.includes(king) ? king : 'treasurer';
}

function rollStart(state) {
  const r = getParams().start;
  return {
    castleHp: int(state, ...r.castleHp),
    gold: int(state, ...r.gold),
    food: int(state, ...r.food),
    villagers: int(state, ...r.villagers),
    soldiers: int(state, ...r.soldiers),
    archers: int(state, ...r.archers),
    catapults: int(state, ...r.catapults),
    guards: int(state, ...r.guards),
    assassins: int(state, ...r.assassins),
  };
}

function makePlayer(id, isAI, name, king, start) {
  return {
    id,
    isAI,
    name,
    king,
    kingAlive: true,
    castleHp: start.castleHp,
    castleMaxHp: start.castleHp,
    gold: start.gold,
    food: start.food,
    villagers: start.villagers,
    soldiers: start.soldiers,
    archers: start.archers,
    catapults: start.catapults,
    guards: start.guards,
    assassins: start.assassins,
    stats: createStats(),
  };
}

/**
 * options: { mode: 'hvh'|'hva', aiLevel, seed, names:[a,b], kings:[a,b], fixedStart? }
 * `fixedStart` (tutorial) sustituye los valores sorteados por valores fijos para ambos jugadores.
 */
export function createGame(options = {}) {
  const p = getParams();
  const mode = options.mode || 'hva';
  const seed = options.seed == null ? (Math.random() * 4294967296) >>> 0 : options.seed >>> 0;
  const state = {
    seed,
    rngState: seedToState(seed),
    mode,
    aiLevel: mode === 'hva' ? options.aiLevel || 'normal' : null,
    turn: 1,
    currentPlayer: 0,
    maxTurnsPerPlayer: options.maxTurnsPerPlayer || p.maxTurnsPerPlayer,
    villagerArrival: options.villagerArrival || p.economy.villagerArrival,
    phase: 'normal',
    players: [],
    market: null,
    log: [],
    pendingEvent: null,
    priceBoost: null,
    result: null,
    actedThisTurn: false,
    turnStarted: false,
    options: {
      mode,
      aiLevel: mode === 'hva' ? options.aiLevel || 'normal' : null,
      seed,
      names: options.names || null,
      kings: options.kings || null,
      fixedStart: options.fixedStart || null,
      maxTurnsPerPlayer: options.maxTurnsPerPlayer || null,
      villagerArrival: options.villagerArrival || null,
      online: options.online || null, // { local, sessionId } en partidas en línea (spec 003)
    },
  };

  const names = options.names || ['Jugador 1', mode === 'hva' ? 'Rey Rival (IA)' : 'Jugador 2'];
  const kings = options.kings || [KINGS[0], KINGS[1]];
  const startA = options.fixedStart ? { ...options.fixedStart } : rollStart(state);
  const startB = options.fixedStart ? { ...options.fixedStart } : rollStart(state);
  state.players = [
    makePlayer(0, false, names[0], normalizeKing(kings[0]), startA),
    makePlayer(1, mode === 'hva', names[1], normalizeKing(kings[1]), startB),
  ];
  state.market = initialMarket(state);
  // Quién empieza: se sortea con la semilla (aclaración U2)
  state.currentPlayer = int(state, 0, 1);
  state.firstPlayer = state.currentPlayer;
  assertInvariants(state);
  return state;
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

/** Número de ronda (1..maxTurnsPerPlayer) a la que pertenece el turno global actual. */
export function roundOf(turn) {
  return Math.floor((turn - 1) / 2) + 1;
}

/** Lanza un error si algún valor es negativo, decimal o supera su máximo. */
export function assertInvariants(state) {
  const p = getParams();
  for (const pl of state.players) {
    const fields = ['castleHp', 'castleMaxHp', 'gold', 'food', ...UNIT_FIELDS];
    for (const f of fields) {
      const v = pl[f];
      if (!Number.isInteger(v)) throw new Error(`Jugador ${pl.id}: ${f} no es entero (${v})`);
      if (v < 0) throw new Error(`Jugador ${pl.id}: ${f} es negativo (${v})`);
    }
    if (pl.castleHp > pl.castleMaxHp) throw new Error(`Jugador ${pl.id}: castleHp supera castleMaxHp`);
  }
  return true;
}
