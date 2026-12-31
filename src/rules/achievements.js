// Logros locales (FR-016 a FR-018 de la spec 002): 21 en total, con progreso persistente.

import { getParams } from './params.js';
import { load, save, KEYS } from '../storage.js';
import { KING_IDS } from './kings.js';
import { normalizeKing } from './state.js';

export const ACHIEVEMENTS = {
  // --- de la v0 ---
  noLosses: { name: 'Sin bajas', desc: 'Gana sin perder ni un soldado.', group: 'Victoria' },
  regicide: { name: 'Regicida', desc: 'Gana asesinando al rey enemigo.', group: 'Victoria' },
  siege: { name: 'Asedio', desc: 'Gana destruyendo el castillo enemigo.', group: 'Victoria' },
  treasure: { name: 'Tesoro', desc: 'Acumula 20.000 de oro.', group: 'Economía' },
  endurance: { name: 'Resistencia', desc: 'Gana por puntos en la fase final.', group: 'Victoria' },
  veteran: { name: 'Veterano', desc: 'Juega 10 partidas.', group: 'Constancia' },
  // --- nuevos ---
  conqueror: { name: 'Conquistador', desc: 'Gana por invasión.', group: 'Victoria' },
  lightning: { name: 'Relámpago', desc: 'Gana en 10 rondas o menos.', group: 'Victoria' },
  comeback: { name: 'Remontada', desc: 'Gana tras ir por detrás en puntos a mitad de partida.', group: 'Victoria' },
  untouched: { name: 'Sin tocar el castillo', desc: 'Gana sin perder puntos de vida de tu castillo.', group: 'Victoria' },
  granary: { name: 'Granero', desc: 'Acumula 50.000 de comida.', group: 'Economía' },
  builder: { name: 'Constructor', desc: 'Reconstruye 10.000 puntos de vida en una partida.', group: 'Economía' },
  frugal: { name: 'Frugal', desc: 'Gana gastando menos de 10.000 de oro.', group: 'Economía' },
  arrows: { name: 'Lluvia de flechas', desc: 'Causa 5.000 bajas con tus arqueros en una partida.', group: 'Ejército' },
  demolisher: { name: 'Demoledor', desc: 'Causa 8.000 de daño al castillo rival en una partida.', group: 'Ejército' },
  guardHunter: { name: 'Cazador de guardias', desc: 'Mata 20 guardias reales en una partida.', group: 'Ejército' },
  survivor: { name: 'Superviviente', desc: 'Gana tras sufrir hambruna.', group: 'Azar y variedad' },
  tester: { name: 'Probador', desc: 'Gana con cada uno de los cuatro reyes.', group: 'Azar y variedad' },
  collector: { name: 'Coleccionista', desc: 'Obtén la mitad de los logros.', group: 'Azar y variedad' },
  regular: { name: 'Habitual', desc: 'Juega 25 partidas.', group: 'Constancia' },
  unbeaten: { name: 'Imbatible', desc: 'Gana 5 partidas seguidas contra la IA.', group: 'Constancia' },
};

export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS);

/* ---------- Progreso persistente entre partidas (jct.progress.v1) ---------- */

export function emptyProgress() {
  return { gamesPlayed: 0, winStreak: 0, winsByKing: Object.fromEntries(KING_IDS.map((k) => [k, 0])) };
}

/** Normaliza un progreso leído: rellena lo que falte y trata un rey retirado como El Tesorero. */
export function normalizeProgress(p) {
  const base = emptyProgress();
  if (!p || typeof p !== 'object') return base;
  base.gamesPlayed = Number.isInteger(p.gamesPlayed) && p.gamesPlayed >= 0 ? p.gamesPlayed : 0;
  base.winStreak = Number.isInteger(p.winStreak) && p.winStreak >= 0 ? p.winStreak : 0;
  for (const [k, n] of Object.entries(p.winsByKing || {})) {
    const king = normalizeKing(k);
    if (Number.isInteger(n) && n > 0) base.winsByKing[king] += n;
  }
  return base;
}

/**
 * Carga el progreso. Si no existe, lo crea con las partidas del perfil de la IA para no perder el
 * avance del logro «Veterano» (migración de la v0).
 */
export function loadProgress(profileGames = 0) {
  const raw = load(KEYS.progress, null);
  if (raw) return normalizeProgress(raw);
  const p = emptyProgress();
  p.gamesPlayed = Number.isInteger(profileGames) && profileGames > 0 ? profileGames : 0;
  return p;
}

export function saveProgress(progress) {
  return save(KEYS.progress, progress);
}

/** Devuelve el progreso tras una partida contra la IA (no muta el recibido). */
export function updateProgress(progress, result, playerIdx, king) {
  const p = normalizeProgress(progress);
  p.gamesPlayed += 1;
  if (result.winner === playerIdx) {
    p.winStreak += 1;
    p.winsByKing[normalizeKing(king)] += 1;
  } else {
    p.winStreak = 0;
  }
  return p;
}

/**
 * Devuelve los logros NUEVOS de `playerIdx` en esta partida.
 * `progress` es el progreso YA actualizado con esta partida. `unlocked` es la lista [{id,...}] guardada.
 */
export function evaluateAchievements(result, progress, playerIdx = 0, unlocked = []) {
  const a = getParams().achievements;
  const prog = normalizeProgress(progress);
  const have = new Set((unlocked || []).map((x) => x.id));
  const st = result.stats[playerIdx];
  const won = result.winner === playerIdx;
  const rounds = Math.ceil((result.turns || 0) / 2);
  const earned = [];
  const grant = (id) => {
    if (!have.has(id) && !earned.some((e) => e.id === id)) earned.push({ id, unlockedAt: Date.now(), gameSeed: result.seed ?? null });
  };

  // --- de la v0 ---
  if (won && st.casualtiesSuffered.soldiers <= a.noLossesSoldiers) grant('noLosses');
  if (won && result.reason === 'kingKilled') grant('regicide');
  if (won && result.reason === 'castleDestroyed') grant('siege');
  if (st.maxGold >= a.treasureGold) grant('treasure');
  if (won && result.reason === 'points' && st.turnsInFinalPhase > 0) grant('endurance');
  if (prog.gamesPlayed >= a.veteranGames) grant('veteran');
  // --- nuevos ---
  if (won && result.reason === 'invasion') grant('conqueror');
  if (won && rounds <= a.lightningRounds) grant('lightning');
  if (won && st.scoreAtMidgame && st.scoreAtMidgame.self < st.scoreAtMidgame.foe) grant('comeback');
  if (won && st.castleDamageTaken === 0) grant('untouched');
  if (st.maxFood >= a.granaryFood) grant('granary');
  if (st.castleRepaired >= a.builderHp) grant('builder');
  if (won && st.goldSpent < a.frugalGold) grant('frugal');
  if (st.archerKills >= a.arrowsKills) grant('arrows');
  if (st.castleDamageDealt >= a.demolisherDamage) grant('demolisher');
  if (st.guardsKilled >= a.guardHunterKills) grant('guardHunter');
  if (won && st.starvationDeaths > 0) grant('survivor');
  if (KING_IDS.every((k) => (prog.winsByKing[k] || 0) > 0)) grant('tester');
  if (prog.gamesPlayed >= a.regularGames) grant('regular');
  if (prog.winStreak >= a.unbeatenStreak) grant('unbeaten');
  // Coleccionista: mitad de los logros, contando los que se acaban de ganar en esta partida
  if (have.size + earned.length >= a.collectorCount) grant('collector');
  return earned;
}

export function loadAchievements() {
  return load(KEYS.achievements, []);
}

export function saveAchievements(list) {
  return save(KEYS.achievements, list);
}
