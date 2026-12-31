// Motor de acciones (contrato: specs/001-juego-castillos-turnos/contracts/rules-engine.md).
// Una acción por turno. validateAction no modifica nada; applyAction valida antes de resolver.

import { getParams } from './params.js';
import { assertInvariants } from './state.js';
import { startTurn, endTurn, UNIT_NAME, foodConsumption } from './turn.js';
import { unitYield, catapultCost, catapultUnitPrice, maxAffordableCatapults } from './market.js';
import { finishGame } from './scoring.js';
import {
  resolveInvasion, resolveArchers, resolveCatapults, resolveInfiltration,
} from './combat.js';
import { addAction, addSpent, addCasualties, totalCasualties, noteFood } from './stats.js';
import { fmt } from '../ui/format.js';

export const ATTACK_TYPES = ['invade', 'shoot', 'bombard', 'infiltrate'];
export const BUY_ITEMS = ['food', 'bow', 'catapult', 'guard', 'assassin'];
export const ITEM_NAME = { food: 'comida', bow: 'arcos', catapult: 'catapultas', guard: 'guardias reales', assassin: 'asesinos' };

export { endTurn };

const isInt = (n) => Number.isInteger(n);

/** Oro por punto de vida (puede ser decimal, por ejemplo 0,5; el doble en la fase final). */
function repairUnitCost(state) {
  const p = getParams();
  return p.economy.repairCostPerHp * (state.phase === 'final' ? p.finalPhase.repairCostMult : 1);
}

/** Oro necesario para recuperar `hp` puntos enteros: siempre un entero (spec 002 FR-015). */
export function repairCost(state, hp) {
  return Math.ceil(hp * repairUnitCost(state) - 1e-9);
}

/** Puntos de vida enteros que se recuperan con `gold` de oro. */
function repairHpFor(state, gold, missing) {
  const unit = repairUnitCost(state);
  let hp = Math.min(missing, Math.floor(gold / unit + 1e-9));
  while (hp > 0 && repairCost(state, hp) > gold) hp--; // por redondeos
  return hp;
}

/** Cantidades máximas permitidas para cada acción del jugador actual (las usa la interfaz). */
export function limits(state) {
  const me = state.players[state.currentPlayer];
  const p = getParams();
  const prices = state.market.prices;
  const buy = {};
  for (const item of BUY_ITEMS) {
    let max = Math.floor(me.gold / prices[item]);
    if (item === 'bow') max = Math.min(max, me.villagers);
    if (item === 'catapult') max = maxAffordableCatapults(state, state.currentPlayer); // coste creciente, sin tope
    buy[item] = Math.max(0, max);
  }
  const missing = me.castleMaxHp - me.castleHp;
  const unit = repairUnitCost(state);
  return {
    buy,
    train: Math.max(0, Math.min(me.villagers, Math.floor(me.gold / p.economy.trainCost))),
    repairGold: missing > 0 ? Math.min(me.gold, repairCost(state, missing)) : 0,
    repairUnitCost: unit,
    invade: me.soldiers,
    shoot: me.archers,
    bombard: me.catapults,
    infiltrate: me.assassins >= 1 ? 1 : 0,
  };
}

/** Comprueba una acción sin modificar el estado. */
export function validateAction(state, action) {
  const fail = (reason) => ({ ok: false, reason });
  if (!action || typeof action.type !== 'string') return fail('Acción no reconocida.');
  if (state.phase === 'ended') return fail('La partida ha terminado: no se admiten más acciones.');
  if (action.player != null && action.player !== state.currentPlayer) {
    return fail('No es tu turno: espera a que juegue el otro jugador.');
  }
  if (state.actedThisTurn) return fail('Ya has realizado tu acción de este turno.');

  const p = getParams();
  const me = state.players[state.currentPlayer];
  const prices = state.market.prices;

  switch (action.type) {
    case 'pass':
      return { ok: true };

    case 'buy': {
      if (!BUY_ITEMS.includes(action.item)) return fail('Artículo desconocido.');
      if (!isInt(action.qty) || action.qty < 1) return fail('Indica una cantidad entera de al menos 1.');
      if (action.item === 'bow' && action.qty > me.villagers) {
        return fail(`Cada arco convierte a un aldeano en arquero y solo te quedan ${fmt(me.villagers)} aldeanos.`);
      }
      const cost = action.item === 'catapult' ? catapultCost(state, state.currentPlayer, action.qty) : prices[action.item] * action.qty;
      if (cost > me.gold) return fail(`Oro insuficiente: cuesta ${fmt(cost)} y tienes ${fmt(me.gold)}.`);
      return { ok: true };
    }

    case 'train': {
      if (!isInt(action.qty) || action.qty < 1) return fail('Indica una cantidad entera de al menos 1.');
      if (action.qty > me.villagers) return fail(`Solo tienes ${fmt(me.villagers)} aldeanos para convertir.`);
      const cost = p.economy.trainCost * action.qty;
      if (cost > me.gold) return fail(`Oro insuficiente: cuesta ${fmt(cost)} y tienes ${fmt(me.gold)}.`);
      return { ok: true };
    }

    case 'repair': {
      if (me.castleHp >= me.castleMaxHp) return fail('Tu castillo no está dañado.');
      if (!isInt(action.gold) || action.gold < 1) return fail('Indica una cantidad de oro entera de al menos 1.');
      if (action.gold > me.gold) return fail(`Oro insuficiente: tienes ${fmt(me.gold)}.`);
      if (repairHpFor(state, action.gold, me.castleMaxHp - me.castleHp) < 1) return fail('Esa cantidad de oro no basta para reparar ni un punto de vida.');
      return { ok: true };
    }

    case 'invade':
    case 'shoot':
    case 'bombard': {
      const field = { invade: 'soldiers', shoot: 'archers', bombard: 'catapults' }[action.type];
      const n = action[field];
      if (!isInt(n) || n < 1) return fail(`Indica cuántos ${UNIT_NAME[field]} envías (al menos 1).`);
      if (me[field] < 1) return fail(`No tienes ${UNIT_NAME[field]} para atacar.`);
      if (n > me[field]) return fail(`Solo tienes ${fmt(me[field])} ${UNIT_NAME[field]}.`);
      return { ok: true };
    }

    case 'infiltrate':
      if (me.assassins < 1) return fail('No tienes ningún asesino para infiltrar.');
      return { ok: true };

    default:
      return fail('Acción no reconocida.');
  }
}

/** Acciones legales con cantidades representativas (para la IA y para habilitar botones). */
export function listLegalActions(state) {
  if (state.phase === 'ended' || state.actedThisTurn) return [];
  const lim = limits(state);
  const out = [{ type: 'pass' }];
  const sizes = (max) => [...new Set([max, Math.ceil(max / 2), Math.ceil(max / 5), Math.ceil(max / 20), 1])].filter((n) => n >= 1 && n <= max);
  for (const item of BUY_ITEMS) for (const qty of sizes(lim.buy[item])) out.push({ type: 'buy', item, qty });
  for (const qty of sizes(lim.train)) out.push({ type: 'train', qty });
  if (lim.repairGold > 0) {
    for (const gold of [...new Set([lim.repairGold, Math.ceil(lim.repairGold / 2)])]) out.push({ type: 'repair', gold });
  }
  for (const n of sizes(lim.invade)) out.push({ type: 'invade', soldiers: n });
  for (const n of sizes(lim.shoot)) out.push({ type: 'shoot', archers: n });
  for (const n of sizes(lim.bombard)) out.push({ type: 'bombard', catapults: n });
  if (lim.infiltrate) out.push({ type: 'infiltrate' });
  return out.filter((a) => validateAction(state, a).ok);
}

function lossText(losses) {
  const parts = Object.entries(losses).filter(([, n]) => n > 0).map(([u, n]) => `${fmt(n)} ${UNIT_NAME[u]}`);
  return parts.length ? parts.join(', ') : 'ninguna baja';
}

function markFirstAttack(me, state) {
  if (!me.stats.firstAttackTurn) me.stats.firstAttackTurn = state.turn;
}

function victory(state, winnerIdx, reason, events, text) {
  finishGame(state, winnerIdx, reason);
  events.push({ kind: 'victory', target: winnerIdx, amount: 0, text });
}

/** Comprueba las condiciones de victoria tras una acción. Si coinciden varias, gana quien actuó. */
function checkVictory(state, actorIdx, events, flags) {
  const other = 1 - actorIdx;
  const a = state.players[actorIdx];
  const d = state.players[other];
  if (state.phase === 'ended') return;
  const actorWins = d.castleHp <= 0 || flags.invasionSuccess || !d.kingAlive;
  const actorLoses = a.castleHp <= 0 || !a.kingAlive;
  if (actorWins) {
    let reason = 'castleDestroyed';
    let text = `¡El castillo de ${d.name} ha sido destruido! Gana ${a.name}.`;
    if (!d.kingAlive) {
      reason = 'kingKilled';
      text = `¡El rey de ${d.name} ha sido asesinado! Gana ${a.name}.`;
    } else if (flags.invasionSuccess) {
      reason = 'invasion';
      text = `¡La invasión ha triunfado! ${a.name} conquista el castillo de ${d.name}.`;
    }
    victory(state, actorIdx, reason, events, text);
  } else if (actorLoses) {
    victory(state, other, 'castleDestroyed', events, `${a.name} ha caído. Gana ${d.name}.`);
  }
}

/**
 * Estimación de una compra de comida (spec 002 FR-004 a FR-007). `units` son unidades de comida
 * (múltiplos de `foodLot`), no lotes. No modifica el estado.
 * Devuelve { food, gold, turnsCovered, turnsTotal, starvesNext } o null si la cantidad no es válida.
 */
export function foodPurchasePreview(state, units) {
  const lot = getParams().market.foodLot;
  if (!Number.isInteger(units) || units < lot || units % lot !== 0) return null;
  const me = state.players[state.currentPlayer];
  const lots = units / lot;
  const need = foodConsumption(me);
  const gold = lots * state.market.prices.food;
  return {
    food: units,
    gold,
    lots,
    turnsCovered: need > 0 ? units / need : null,
    turnsTotal: need > 0 ? (me.food + units) / need : null,
    starvesNext: me.food < need && me.food + units < need,
    starvesNow: me.food < need,
    consumption: need,
  };
}

/** Aplica las muertes colaterales de un ataque a distancia (guardias, asesinos y catapultas del rival). */
function applyCollateral(me, foe, col, events) {
  if (!col) return;
  const partes = [];
  if (col.guards > 0) {
    foe.guards -= col.guards;
    me.stats.guardsKilled += col.guards;
    partes.push(`${fmt(col.guards)} guardias reales`);
  }
  if (col.assassins > 0) {
    foe.assassins -= col.assassins;
    me.stats.assassinsKilled += col.assassins;
    partes.push(`${fmt(col.assassins)} asesinos`);
  }
  if (col.catapults > 0) {
    foe.catapults -= col.catapults;
    me.stats.catapultsDestroyed += col.catapults;
    partes.push(`${fmt(col.catapults)} catapultas`);
  }
  if (partes.length) {
    events.push({ kind: 'casualties', target: foe.id, amount: col.guards + col.assassins + col.catapults, text: `¡Daño colateral! ${me.name} acaba también con ${partes.join(', ')} de ${foe.name}.` });
  }
}

/**
 * Resuelve la acción del jugador actual. Devuelve { state, events, ended, ok, reason }.
 *
 * Orden garantizado (contrato rules-engine.md, spec 002 FR-001 y FR-002):
 *   1. se arranca el turno si no estaba arrancado (cobro de oro, comida, precios, eventos, fase final);
 *   2. se valida la acción con el estado ya actualizado;
 *   3. si es inválida no se consume la acción (solo ha podido arrancar el turno, que es idempotente);
 *   4. si es válida se resuelve y se comprueba el fin de partida.
 * Así la partida real y la repetición recorren exactamente el mismo camino.
 */
export function applyAction(state, action) {
  let startEvents = [];
  const canStart = state.phase !== 'ended' && !state.turnStarted && (action?.player == null || action.player === state.currentPlayer);
  if (canStart) startEvents = startTurn(state).events;

  const v = validateAction(state, action);
  if (!v.ok) return { state, events: [], startEvents, ended: state.phase === 'ended', ok: false, reason: v.reason };

  const p = getParams();
  const idx = state.currentPlayer;
  const me = state.players[idx];
  const foe = state.players[1 - idx];
  const events = [];
  const flags = { invasionSuccess: false };
  const prices = state.market.prices;

  addAction(me.stats, action.type);

  switch (action.type) {
    case 'pass':
      events.push({ kind: 'pass', target: idx, amount: 0, text: `${me.name} pasa el turno.` });
      break;

    case 'buy': {
      const cost = action.item === 'catapult' ? catapultCost(state, idx, action.qty) : prices[action.item] * action.qty;
      me.gold -= cost;
      addSpent(me.stats, cost);
      if (action.item === 'food') {
        const gained = action.qty * unitYield('food');
        me.food += gained;
        noteFood(me.stats, me.food);
        events.push({ kind: 'purchase', target: idx, amount: gained, text: `${me.name} compra ${fmt(gained)} de comida por ${fmt(cost)} de oro.` });
      } else if (action.item === 'bow') {
        me.villagers -= action.qty;
        me.archers += action.qty;
        events.push({ kind: 'purchase', target: idx, amount: action.qty, text: `${me.name} compra ${fmt(action.qty)} arcos por ${fmt(cost)} de oro: otros tantos aldeanos se hacen arqueros.` });
      } else {
        const field = { catapult: 'catapults', guard: 'guards', assassin: 'assassins' }[action.item];
        me[field] += action.qty;
        const sig = action.item === 'catapult' ? ` La siguiente catapulta le costará ${fmt(catapultUnitPrice(state, idx, 0))} de oro.` : '';
        events.push({ kind: 'purchase', target: idx, amount: action.qty, text: `${me.name} compra ${fmt(action.qty)} ${ITEM_NAME[action.item]} por ${fmt(cost)} de oro.${sig}` });
      }
      break;
    }

    case 'train': {
      const cost = p.economy.trainCost * action.qty;
      me.gold -= cost;
      addSpent(me.stats, cost);
      me.villagers -= action.qty;
      me.soldiers += action.qty;
      events.push({ kind: 'training', target: idx, amount: action.qty, text: `${me.name} convierte ${fmt(action.qty)} aldeanos en soldados (${fmt(cost)} de oro).` });
      break;
    }

    case 'repair': {
      const missing = me.castleMaxHp - me.castleHp;
      const hp = repairHpFor(state, action.gold, missing);
      const cost = repairCost(state, hp);
      me.gold -= cost;
      addSpent(me.stats, cost);
      me.castleHp += hp;
      me.stats.castleRepaired += hp;
      events.push({ kind: 'repair', target: idx, amount: hp, text: `${me.name} reconstruye ${fmt(hp)} puntos de vida del castillo por ${fmt(cost)} de oro.` });
      break;
    }

    case 'invade': {
      markFirstAttack(me, state);
      me.stats.invasionsLaunched += 1;
      const r = resolveInvasion(state, idx, action.soldiers);
      me.soldiers -= r.lossA;
      foe.soldiers -= r.lossD;
      addCasualties(foe.stats, me.stats, { soldiers: r.lossA });
      addCasualties(me.stats, foe.stats, { soldiers: r.lossD });
      events.push({
        kind: 'casualties', target: idx, amount: r.lossD,
        text: `${me.name} invade con ${fmt(r.sent)} soldados contra ${fmt(r.defenders)} defensores: pierde ${fmt(r.lossA)} y ${foe.name} pierde ${fmt(r.lossD)}.`,
      });
      if (r.success) {
        flags.invasionSuccess = true;
      } else {
        events.push({
          kind: 'casualties', target: foe.id, amount: 0,
          text: `La defensa resiste: quedan ${fmt(r.remaining)} defensores (para vencer debían quedar ${fmt(r.threshold)} o menos y menos que los atacantes).`,
        });
      }
      break;
    }

    case 'shoot': {
      markFirstAttack(me, state);
      const r = resolveArchers(state, idx, action.archers);
      for (const [u, n] of Object.entries(r.losses)) foe[u] -= n;
      addCasualties(me.stats, foe.stats, r.losses);
      me.stats.archerKills += totalCasualties(r.losses);
      events.push({ kind: 'casualties', target: foe.id, amount: totalCasualties(r.losses), text: `${me.name} dispara con ${fmt(r.sent)} arqueros: ${foe.name} sufre ${lossText(r.losses)}.` });
      applyCollateral(me, foe, r.collateral, events);
      break;
    }

    case 'bombard': {
      markFirstAttack(me, state);
      const r = resolveCatapults(state, idx, action.catapults);
      foe.castleHp -= r.damage;
      for (const [u, n] of Object.entries(r.losses)) foe[u] -= n;
      addCasualties(me.stats, foe.stats, r.losses);
      me.stats.castleDamageDealt += r.damage;
      foe.stats.castleDamageTaken += r.damage;
      events.push({ kind: 'castleDamage', target: foe.id, amount: r.damage, text: `${me.name} bombardea con ${fmt(r.sent)} catapultas: el castillo de ${foe.name} pierde ${fmt(r.damage)} puntos de vida (${fmt(foe.castleHp)} restantes).` });
      if (totalCasualties(r.losses) > 0) {
        events.push({ kind: 'casualties', target: foe.id, amount: totalCasualties(r.losses), text: `Las piedras también matan a ${lossText(r.losses)}.` });
      }
      applyCollateral(me, foe, r.collateral, events);
      break;
    }

    case 'infiltrate': {
      markFirstAttack(me, state);
      me.stats.infiltrationsLaunched += 1;
      const r = resolveInfiltration(state, idx);
      for (const d of r.duels) {
        const text = {
          killed: `Duelo ${d.index}/${d.of}: el asesino mata al guardia.`,
          evaded: `Duelo ${d.index}/${d.of}: el asesino evade al guardia.`,
          died: `Duelo ${d.index}/${d.of}: ¡el guardia mata al asesino!`,
        }[d.result];
        events.push({ kind: 'duel', target: foe.id, amount: 0, text, result: d.result });
        if (d.result === 'killed') me.stats.duels.killedGuard += 1;
        if (d.result === 'evaded') me.stats.duels.evaded += 1;
        if (d.result === 'died') me.stats.duels.assassinDied += 1;
      }
      foe.guards -= r.killed;
      me.stats.guardsKilled += r.killed;
      addCasualties(me.stats, foe.stats, { guards: r.killed });
      if (r.assassinDied) {
        me.assassins -= 1;
        addCasualties(foe.stats, me.stats, { assassins: 1 });
        events.push({ kind: 'casualties', target: idx, amount: 1, text: `La infiltración fracasa: ${me.name} pierde al asesino tras matar a ${fmt(r.killed)} guardias.` });
      } else {
        foe.kingAlive = false;
        events.push({ kind: 'casualties', target: foe.id, amount: 1, text: `El asesino supera a los ${fmt(r.guards)} guardias y llega hasta el rey de ${foe.name}.` });
      }
      break;
    }
  }

  me.stats.maxGold = Math.max(me.stats.maxGold, me.gold);
  state.actedThisTurn = true;
  checkVictory(state, idx, events, flags);
  state.log.push({ turn: state.turn, player: idx, action: { ...action, player: undefined }, events: [...events], startEvents: startEvents.length ? startEvents : state.turnStartEvents || [] });
  assertInvariants(state);
  return { state, events, startEvents, ended: state.phase === 'ended', ok: true };
}
