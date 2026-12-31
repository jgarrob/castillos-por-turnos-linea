// Puntuación para el final por turnos y construcción del resultado (research §8).

import { getParams } from './params.js';

export function computeScore(player) {
  const s = getParams().score;
  return Math.round(
    player.castleHp * s.castleHp +
      player.villagers * s.villagers +
      player.soldiers * s.soldiers +
      player.archers * s.archers +
      player.catapults * s.catapults +
      player.guards * s.guards +
      player.assassins * s.assassins
  );
}

/** Cierra la partida: `winner` es 0, 1 o null (empate). `reason` según data-model.md · GameResult. */
export function finishGame(state, winner, reason) {
  state.phase = 'ended';
  // Puntos de cada jugador en la ronda central, para el logro «Remontada»
  for (const p of state.players) {
    p.stats.scoreAtMidgame = state.midgame
      ? { self: state.midgame.scores[p.id], foe: state.midgame.scores[1 - p.id] }
      : null;
  }
  state.result = {
    winner,
    reason,
    finalScores: [computeScore(state.players[0]), computeScore(state.players[1])],
    stats: [state.players[0].stats, state.players[1].stats],
    turns: state.turn,
  };
  return state.result;
}

/** Final por límite de turnos: gana quien tenga más puntos; si hay igualdad, empate. */
export function finishByPoints(state) {
  const a = computeScore(state.players[0]);
  const b = computeScore(state.players[1]);
  if (a === b) return finishGame(state, null, 'draw');
  return finishGame(state, a > b ? 0 : 1, 'points');
}

export const REASON_TEXT = {
  castleDestroyed: 'Castillo destruido',
  invasion: 'Invasión con éxito',
  kingKilled: 'El rey ha sido asesinado',
  points: 'Victoria por puntos',
  draw: 'Empate',
  abandon: 'Victoria por abandono',
  desync: 'Partida detenida: los dos juegos no coinciden',
};

/** Cierra la partida porque `loserIdx` abandonó o no volvió a tiempo (spec 003 FR-012 y FR-013). */
export function resignGame(state, loserIdx) {
  if (state.phase === 'ended') return state.result;
  return finishGame(state, 1 - loserIdx, 'abandon');
}

/** Cierra la partida sin ganador porque las huellas de los dos clientes no coinciden. */
export function desyncGame(state) {
  if (state.phase === 'ended') return state.result;
  return finishGame(state, null, 'desync');
}
