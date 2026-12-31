// Resolución de combates (research §7). Todo el azar sale del generador del estado.
// Cada función devuelve un resultado detallado; actions.js lo aplica al estado.

import { getParams } from './params.js';
import { float, next } from './rng.js';
import { killsGuardMult, assassinDiesMult, archerCasualtyMult, catapultMult } from './kings.js';

function inFinal(state) {
  return state.phase === 'final';
}

function invasionParams(state) {
  const p = getParams();
  const fin = inFinal(state);
  return {
    advantage: fin ? p.finalPhase.defenderAdvantage : p.combat.defenderAdvantage,
    threshold: fin ? p.finalPhase.invasionThreshold : p.combat.invasionThreshold,
    factor: p.combat.casualtyFactor,
    roll: p.combat.attackRoll,
  };
}

/** Invasión: A soldados del atacante contra los soldados del defensor. */
export function resolveInvasion(state, attIdx, A) {
  const def = state.players[1 - attIdx];
  const q = invasionParams(state);
  const D = def.soldiers;
  const forceAtk = A * float(state, ...q.roll);
  const forceDef = D * q.advantage * float(state, ...q.roll);
  const lossA = Math.min(A, Math.round(forceDef * q.factor));
  const lossD = Math.min(D, Math.round(forceAtk * q.factor));
  const survivors = A - lossA;
  const remaining = D - lossD;
  const success = survivors > remaining && remaining <= q.threshold;
  return { sent: A, defenders: D, lossA, lossD, survivors, remaining, threshold: q.threshold, success };
}

/**
 * Muertes colaterales: un ensayo independiente por unidad enviada con el generador de la partida.
 * Nunca mata más unidades de las que tiene el rival (FR-030). `perUnit` = { guard, assassin, catapult }.
 */
export function rollCollateral(state, attIdx, sent, perUnit) {
  const def = state.players[1 - attIdx];
  const out = { guards: 0, assassins: 0, catapults: 0 };
  // Binomial(sent, p) exacta sin hacer una tirada por unidad: se salta de acierto en acierto con la
  // distribución geométrica (coste proporcional al número de aciertos, no al de unidades enviadas).
  // Sin Math.log: el último decimal de las funciones transcendentes puede diferir entre navegadores y
  // las partidas en línea exigen resultados idénticos. Se salta de acierto en acierto buscando, por
  // bisección con solo multiplicaciones, la posición k tal que (1-p)^k <= u (inversión de la geométrica).
  const binomial = (p, available) => {
    if (available <= 0 || p <= 0 || sent <= 0) return 0;
    if (p >= 1) return Math.min(sent, available);
    const q = 1 - p;
    // potencia entera por cuadrados: solo multiplicaciones (exactas y reproducibles)
    const powQ = (k) => { let r = 1, b = q, e = k; while (e > 0) { if (e & 1) r *= b; b *= b; e >>= 1; } return r; };
    let hits = 0;
    let pos = 0;
    for (;;) {
      const u = Math.max(next(state), 1e-12);
      // menor k >= 0 con q^(k+1) <= u  → la siguiente acierta en la posición pos + k + 1
      let lo = 0, hi = 1;
      while (powQ(hi) > u && hi < 4294967296) hi *= 2;
      while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (powQ(mid + 1) <= u) hi = mid; else lo = mid + 1; }
      pos += lo + 1;
      if (pos > sent) break;
      hits++;
      if (hits >= available) break;
    }
    return Math.min(hits, available);
  };
  out.guards = binomial(perUnit.guard || 0, def.guards);
  out.assassins = binomial(perUnit.assassin || 0, def.assassins);
  out.catapults = binomial(perUnit.catapult || 0, def.catapults);
  return out;
}

/** Arqueros: bajas por unidad según la cuota de cada una; las no causadas a soldados NO se reasignan. */
export function resolveArchers(state, attIdx, N) {
  const att = state.players[attIdx];
  const def = state.players[1 - attIdx];
  const c = getParams().combat.archers;
  const total = Math.round(N * c.perArcher * float(state, ...c.roll) * archerCasualtyMult(att));
  const losses = { villagers: 0, soldiers: 0, archers: 0 };
  for (const unit of ['villagers', 'soldiers', 'archers']) {
    losses[unit] = Math.min(def[unit], Math.round(total * c.split[unit]));
  }
  const collateral = rollCollateral(state, attIdx, N, getParams().collateral.archers);
  return { sent: N, requested: total, losses, collateral };
}

/** Catapultas: daño al castillo y bajas proporcionales entre aldeanos, soldados y arqueros. */
export function resolveCatapults(state, attIdx, C) {
  const def = state.players[1 - attIdx];
  const p = getParams();
  const c = p.combat.catapults;
  const king = catapultMult(state.players[attIdx]);
  const mult = (inFinal(state) ? p.finalPhase.catapultDamageMult : 1) * king;
  const damage = Math.min(def.castleHp, Math.round(C * c.damage * float(state, ...c.roll) * mult));
  const wanted = Math.round(C * c.populationPer * king);
  const pool = def.villagers + def.soldiers + def.archers;
  const losses = { villagers: 0, soldiers: 0, archers: 0 };
  if (pool > 0) {
    const total = Math.min(wanted, pool);
    let given = 0;
    for (const unit of ['villagers', 'soldiers', 'archers']) {
      const n = Math.min(def[unit], Math.floor((total * def[unit]) / pool));
      losses[unit] = n;
      given += n;
    }
    for (const unit of ['villagers', 'soldiers', 'archers']) {
      if (given >= total) break;
      const n = Math.min(def[unit] - losses[unit], total - given);
      losses[unit] += n;
      given += n;
    }
  }
  const collateral = rollCollateral(state, attIdx, C, p.collateral.catapults);
  return { sent: C, damage, losses, collateral };
}

/**
 * Probabilidades de cada duelo de la infiltración contra este defensor (spec 002 FR-020 a FR-022).
 * La probabilidad de morir crece con los guardias que el defensor tiene AHORA (al empezar el intento).
 */
export function duelOdds(state, defIdx, guards = null) {
  const i = getParams().infiltration;
  const def = state.players[defIdx];
  const g = guards == null ? def.guards : guards;
  const grown = i.assassinDies + i.dieGrowthPerGuard * Math.max(0, g - i.growthFromGuards);
  const die = Math.min(i.dieCap, grown * assassinDiesMult(def));
  const kill = Math.min(1 - die, i.killsGuard * killsGuardMult(def));
  return { die, kill, evade: Math.max(0, 1 - die - kill) };
}

/** Infiltración: el asesino se enfrenta uno a uno a cada guardia (evade / mata / muere). */
export function resolveInfiltration(state, attIdx) {
  const defIdx = 1 - attIdx;
  const def = state.players[defIdx];
  const odds = duelOdds(state, defIdx);
  const total = def.guards;
  const duels = [];
  let killed = 0;
  let assassinDied = false;
  for (let g = 0; g < total; g++) {
    const r = next(state);
    let result;
    if (r < odds.die) {
      result = 'died';
      assassinDied = true;
    } else if (r < odds.die + odds.kill) {
      result = 'killed';
      killed++;
    } else {
      result = 'evaded';
    }
    duels.push({ index: g + 1, of: total, result });
    if (assassinDied) break;
  }
  return { guards: total, duels, killed, assassinDied, success: !assassinDied };
}

/* ---------- Vistas previas para la interfaz (FR-029): no consumen azar ---------- */

export function previewInvasion(state, attIdx, A) {
  const def = state.players[1 - attIdx];
  const q = invasionParams(state);
  const D = def.soldiers;
  const lossAMin = Math.min(A, Math.round(D * q.advantage * q.roll[0] * q.factor));
  const lossAMax = Math.min(A, Math.round(D * q.advantage * q.roll[1] * q.factor));
  const lossDMin = Math.min(D, Math.round(A * q.roll[0] * q.factor));
  const lossDMax = Math.min(D, Math.round(A * q.roll[1] * q.factor));
  // Probabilidad aproximada de éxito: se estima recorriendo el rango de tiradas
  let wins = 0;
  const n = 11;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const ra = q.roll[0] + ((q.roll[1] - q.roll[0]) * i) / (n - 1);
      const rd = q.roll[0] + ((q.roll[1] - q.roll[0]) * j) / (n - 1);
      const la = Math.min(A, Math.round(D * q.advantage * rd * q.factor));
      const ld = Math.min(D, Math.round(A * ra * q.factor));
      if (A - la > D - ld && D - ld <= q.threshold) wins++;
    }
  }
  return { lossA: [lossAMin, lossAMax], lossD: [lossDMin, lossDMax], successChance: wins / (n * n), threshold: q.threshold };
}

export function previewArchers(state, attIdx, N) {
  const c = getParams().combat.archers;
  const def = state.players[1 - attIdx];
  const k = archerCasualtyMult(state.players[attIdx]);
  const per = (unit, roll) => Math.min(def[unit], Math.round(Math.round(N * c.perArcher * roll * k) * c.split[unit]));
  const range = (unit) => [per(unit, c.roll[0]), per(unit, c.roll[1])];
  const byUnit = { villagers: range('villagers'), soldiers: range('soldiers'), archers: range('archers') };
  const total = [byUnit.villagers[0] + byUnit.soldiers[0] + byUnit.archers[0], byUnit.villagers[1] + byUnit.soldiers[1] + byUnit.archers[1]];
  return { casualties: total, byUnit, collateral: collateralPreview(state, attIdx, N, getParams().collateral.archers) };
}

export function previewCatapults(state, attIdx, C) {
  const p = getParams();
  const c = p.combat.catapults;
  const king = catapultMult(state.players[attIdx]);
  const mult = (inFinal(state) ? p.finalPhase.catapultDamageMult : 1) * king;
  const def = state.players[1 - attIdx];
  return {
    damage: [Math.min(def.castleHp, Math.round(C * c.damage * c.roll[0] * mult)), Math.min(def.castleHp, Math.round(C * c.damage * c.roll[1] * mult))],
    casualties: Math.round(C * c.populationPer * king),
    collateral: collateralPreview(state, attIdx, C, p.collateral.catapults),
  };
}

/** Probabilidad y número esperado de muertes colaterales (para la vista previa, sin consumir azar). */
export function collateralPreview(state, attIdx, sent, perUnit) {
  const def = state.players[1 - attIdx];
  const one = (p, available) => ({ perUnit: p, expected: Math.min(available, sent * p), chance: available > 0 ? 1 - Math.pow(1 - p, sent) : 0 });
  return {
    guards: one(perUnit.guard || 0, def.guards),
    assassins: one(perUnit.assassin || 0, def.assassins),
    catapults: one(perUnit.catapult || 0, def.catapults),
  };
}

export function previewInfiltration(state, attIdx) {
  const defIdx = 1 - attIdx;
  const odds = duelOdds(state, defIdx);
  const guards = state.players[defIdx].guards;
  return { guards, odds, successChance: Math.pow(1 - odds.die, guards) };
}
