// Estadísticas por jugador (data-model.md · PlayerStats). Se muestran al terminar (CL1)
// y alimentan el simulador de equilibrado (FR-022).

export const ACTION_TYPES = ['buy', 'train', 'repair', 'invade', 'shoot', 'bombard', 'infiltrate', 'pass'];
export const UNIT_TYPES = ['villagers', 'soldiers', 'archers', 'guards', 'assassins'];

function zeroUnits() {
  return { villagers: 0, soldiers: 0, archers: 0, guards: 0, assassins: 0 };
}

export function createStats() {
  return {
    actions: Object.fromEntries(ACTION_TYPES.map((t) => [t, 0])),
    goldEarned: 0,
    goldSpent: 0,
    foodConsumed: 0,
    maxGold: 0,
    casualtiesCaused: zeroUnits(),
    casualtiesSuffered: zeroUnits(),
    castleDamageDealt: 0,
    castleDamageTaken: 0,
    castleRepaired: 0,
    guardsKilled: 0,
    duels: { evaded: 0, killedGuard: 0, assassinDied: 0 },
    invasionsLaunched: 0,
    infiltrationsLaunched: 0,
    firstAttackTurn: 0, // turno global del primer ataque (0 = ninguno)
    turnsInFinalPhase: 0,
    starvationDeaths: 0,
    maxFood: 0, // máxima comida acumulada (logro Granero)
    archerKills: 0, // bajas causadas por disparos de arqueros (logro Lluvia de flechas)
    scoreAtMidgame: null, // { self, foe } en la ronda central (logro Remontada)
    assassinsKilled: 0, // asesinos rivales muertos por ataques a distancia
    catapultsDestroyed: 0, // catapultas rivales destruidas por bombardeos
    villagersArrived: 0, // aldeanos que han llegado al empezar sus turnos
  };
}

export function addAction(stats, type) {
  stats.actions[type] = (stats.actions[type] || 0) + 1;
}

export function addEarned(stats, gold) {
  stats.goldEarned += gold;
}

export function addSpent(stats, gold) {
  stats.goldSpent += gold;
}

export function noteGold(stats, gold) {
  if (gold > stats.maxGold) stats.maxGold = gold;
}

/** Registra bajas: `losses` es { villagers, soldiers, ... } sufridas por `victim` y causadas por `attacker`. */
export function addCasualties(attackerStats, victimStats, losses) {
  for (const u of UNIT_TYPES) {
    const n = losses[u] || 0;
    if (!n) continue;
    victimStats.casualtiesSuffered[u] += n;
    if (attackerStats) attackerStats.casualtiesCaused[u] += n;
  }
}

export function noteFood(stats, food) {
  if (food > stats.maxFood) stats.maxFood = food;
}

export function totalCasualties(units) {
  return UNIT_TYPES.reduce((s, u) => s + (units[u] || 0), 0);
}
