// Habilidades pasivas de los cuatro reyes (FR-011, spec 002). Valores en params.js.

import { getParams } from './params.js';

export const KING_IDS = ['treasurer', 'sage', 'archer', 'besieger'];

export const KING_INFO = {
  treasurer: { id: 'treasurer', name: 'El Tesorero', desc: '+10 % de oro por turno.' },
  sage: { id: 'sage', name: 'El Sabio', desc: 'El asesino enemigo mata un 20 % más de tus guardias, pero también tiene un 20 % más de probabilidad de morir en cada duelo.' },
  archer: { id: 'archer', name: 'El Arquero', desc: 'Tus arqueros causan un 5 % más de bajas.' },
  besieger: { id: 'besieger', name: 'El Asediador', desc: 'Tus catapultas causan un 5 % más de daño y de bajas.' },
};

export function goldMult(player) {
  return player.king === 'treasurer' ? getParams().kings.treasurer.goldMult : 1;
}

/** Multiplicador de la probabilidad de matar guardias del asesino que ataca a `defender`. */
export function killsGuardMult(defender) {
  return defender.king === 'sage' ? getParams().kings.sage.killsGuardMult : 1;
}

/** Multiplicador de la probabilidad de morir del asesino que ataca a `defender`. */
export function assassinDiesMult(defender) {
  return defender.king === 'sage' ? getParams().kings.sage.assassinDiesMult : 1;
}

export function archerCasualtyMult(attacker) {
  return attacker.king === 'archer' ? getParams().kings.archer.archerCasualtyMult : 1;
}

export function catapultMult(attacker) {
  return attacker.king === 'besieger' ? getParams().kings.besieger.catapultMult : 1;
}
