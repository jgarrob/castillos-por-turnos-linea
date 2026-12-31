// Perfil de estrategia de la persona que juega contra la IA (data-model.md · PlayerProfile).
// La IA adaptativa usa las tendencias para elegir contramedidas (FR-021, CA2).

import { load, save, KEYS } from '../storage.js';

const RECENT_LIMIT = 20;
const PROFILE_VERSION = 1;

export function emptyProfile() {
  return {
    version: PROFILE_VERSION,
    games: 0,
    actionFreq: {},
    winRoutes: { invasion: 0, catapults: 0, assassin: 0 },
    avgFirstAttackTurn: 0,
    recent: [],
  };
}

/** Resumen de una partida desde el punto de vista del jugador `playerIdx`. */
export function summarizeGame(result, playerIdx = 0) {
  const st = result.stats[playerIdx];
  return {
    turns: result.turns,
    won: result.winner === playerIdx,
    reason: result.reason,
    actions: { ...st.actions },
    firstAttackTurn: st.firstAttackTurn,
    scores: result.finalScores,
  };
}

/** Acumula una partida terminada en el perfil. No muta el perfil recibido. */
export function updateProfile(profile, result, playerIdx = 0) {
  const prof = profile ? JSON.parse(JSON.stringify(profile)) : emptyProfile();
  const summary = summarizeGame(result, playerIdx);
  const prevGames = prof.games;
  prof.games += 1;
  for (const [type, n] of Object.entries(summary.actions)) {
    prof.actionFreq[type] = (prof.actionFreq[type] || 0) + n;
  }
  prof.winRoutes.invasion += summary.actions.invade || 0;
  prof.winRoutes.catapults += summary.actions.bombard || 0;
  prof.winRoutes.assassin += summary.actions.infiltrate || 0;
  if (summary.firstAttackTurn) {
    prof.avgFirstAttackTurn = (prof.avgFirstAttackTurn * prevGames + summary.firstAttackTurn) / prof.games;
  }
  prof.recent.push(summary);
  if (prof.recent.length > RECENT_LIMIT) prof.recent = prof.recent.slice(-RECENT_LIMIT);
  return prof;
}

/**
 * Tendencias del jugador entre 0 y 1: proporción de cada vía de ataque y si es pasivo.
 * Con perfil vacío o de menos de 1 partida devuelve ceros (sin contramedidas).
 */
export function profileTendencies(profile) {
  const zero = { invasion: 0, catapults: 0, assassin: 0, passive: false, games: 0 };
  if (!profile || !profile.games) return zero;
  const w = profile.winRoutes;
  const total = w.invasion + w.catapults + w.assassin;
  const t = {
    invasion: total ? w.invasion / total : 0,
    catapults: total ? w.catapults / total : 0,
    assassin: total ? w.assassin / total : 0,
    passive: false,
    games: profile.games,
  };
  // Pasivo: casi nunca ataca o tarda mucho en hacerlo
  const attacks = (profile.actionFreq.invade || 0) + (profile.actionFreq.bombard || 0) + (profile.actionFreq.shoot || 0) + (profile.actionFreq.infiltrate || 0);
  const acts = Object.values(profile.actionFreq).reduce((s, n) => s + n, 0) || 1;
  t.passive = attacks / acts < 0.15 || profile.avgFirstAttackTurn > 14;
  return t;
}

export function loadProfile() {
  return load(KEYS.profile, null) || emptyProfile();
}

export function saveProfile(profile) {
  return save(KEYS.profile, profile);
}

/** Resumen de una partida para el historial (jct.history.v1, máximo 50). */
export function appendHistory(summary) {
  const list = load(KEYS.history, []);
  list.push(summary);
  return save(KEYS.history, list.slice(-50));
}
