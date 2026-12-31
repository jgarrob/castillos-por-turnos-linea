// ÚNICA fuente de cifras y fórmulas de las reglas (FR-014, RF3).
// Los valores son un punto de partida para calibrar jugando y con tools/sim.html.
// Ningún otro archivo debe definir cifras de reglas.

const DEFAULTS = {
  // Valores iniciales aleatorios por jugador, [mínimo, máximo] (FR-028, research §4)
  start: {
    castleHp: [10000, 14000],
    gold: [4000, 6000],
    food: [8000, 12000],
    villagers: [4000, 8000],
    soldiers: [800, 2000],
    archers: [10, 300],
    catapults: [0, 3],
    guards: [10, 20],
    assassins: [0, 1],
  },

  maxTurnsPerPlayer: 24, // límite de turnos por jugador
  finalPhaseTurns: 6, // últimos turnos por jugador que forman la fase final
  eventEvery: 4, // un evento aleatorio cada N turnos globales

  // Economía (research §5)
  economy: {
    goldPerVillager: 0.25,
    // Aldeanos nuevos que llegan al empezar el turno de cada jugador, [mínimo, máximo] (spec 002 FR-034)
    villagerArrival: [100, 400],
    foodDivisor: 5,
    // peso de cada tipo de población en el consumo de comida
    foodWeight: { villagers: 1, soldiers: 2, archers: 2, guards: 2, assassins: 2 },
    starvationRate: 0.1,
    trainCost: 2, // oro por soldado
    repairCostPerHp: 0.5,
  },

  // Mercado (research §6)
  market: {
    basePrice: { food: 20, bow: 24, catapult: 1500, guard: 250, assassin: 1000 },
    foodLot: 100, // una unidad de compra de comida son 100 de comida
    multMin: 0.75,
    multMax: 1.25,
    stepRange: 0.08, // variación aleatoria máxima por turno
    reversion: 0.2, // tirón hacia 1,0 en cada turno
    startSpread: 0.08,
    catapultPriceGrowth: 0.1, // recargo por cada catapulta que ya se tiene (spec 002 FR-031)
  },

  // Combate (research §7)
  combat: {
    attackRoll: [0.8, 1.2],
    defenderAdvantage: 1.2,
    casualtyFactor: 0.25,
    invasionThreshold: 100, // defensores que pueden quedar para que triunfe la invasión
    archers: {
      perArcher: 5,
      roll: [0.7, 1.3],
      // Cuotas sobre las bajas pedidas. El sobrante NO se reasigna (spec 002 FR-009).
      // Aldeanos: 0,60 → 0,30 (−50 %). Soldados: 0,0375 → 0,04125 (+10 % sobre la cuota anterior, 16,5 % de la de la v0).
      split: { villagers: 0.3, soldiers: 0.04125, archers: 0.15 },
    },
    catapults: {
      damage: 500,
      roll: [0.8, 1.2],
      populationPer: 100,
    },
  },

  // Infiltración, probabilidades por duelo (research §7). Suman 1.
  infiltration: {
    assassinDies: 0.06, // probabilidad base de morir por duelo (con 10 guardias o menos)
    killsGuard: 0.6,
    // el resto es «evade al guardia»
    // Curva de dificultad (spec 002 FR-020): más guardias, más probabilidad de morir por duelo
    growthFromGuards: 10, // a partir de cuántos guardias empieza a crecer
    dieGrowthPerGuard: 0.004, // cuánto crece por cada guardia por encima del umbral
    dieCap: 0.9, // tope de la probabilidad de morir por duelo (FR-022)
  },

  // Daños colaterales de los ataques a distancia (spec 002 FR-028 a FR-030), por unidad enviada
  collateral: {
    archers: { guard: 0.0004, assassin: 0.0001, catapult: 0 },
    catapults: { guard: 0.06, assassin: 0.02, catapult: 0.04 },
  },

  // Fase final (research §8)
  finalPhase: {
    catapultDamageMult: 1.5,
    defenderAdvantage: 1.0,
    invasionThreshold: 250,
    repairCostMult: 2,
  },

  // Puntos para el final por turnos
  score: {
    castleHp: 1,
    villagers: 1,
    soldiers: 2,
    archers: 2,
    catapults: 500,
    guards: 50,
    assassins: 300,
  },

  // Reyes (spec 002, FR-011)
  kings: {
    treasurer: { goldMult: 1.1 },
    // El Sabio: el asesino enemigo mata más guardias pero también muere más por duelo
    sage: { killsGuardMult: 1.2, assassinDiesMult: 1.2 },
    archer: { archerCasualtyMult: 1.05 },
    besieger: { catapultMult: 1.05 },
  },

  // Eventos aleatorios (research §14.1)
  events: {
    enabled: true,
    harvestFood: 3000,
    plagueRate: 0.05,
    merchantFactor: 0.85,
    merchantTurns: 2,
    bonanzaGoldPer10Villagers: 3,
    desertionRate: 0.1,
  },

  // Umbrales de los logros (spec 002 FR-016); son estimaciones que se ajustan con partidas reales
  achievements: {
    treasureGold: 20000, veteranGames: 10, noLossesSoldiers: 0,
    granaryFood: 50000, builderHp: 10000, frugalGold: 10000, arrowsKills: 5000,
    demolisherDamage: 8000, guardHunterKills: 20, lightningRounds: 10,
    regularGames: 25, unbeatenStreak: 5, collectorCount: 11,
  },

  ai: { turnPauseMs: 900 },

  // Partidas en línea (spec 003): plazos en segundos, calibrables
  online: {
    challengeSeconds: 60, // un reto sin respuesta caduca
    heartbeatSeconds: 5, // cada cuánto se envía un latido
    deadSeconds: 15, // sin recibir nada durante este tiempo, el otro se da por desconectado
    graceSeconds: 90, // tiempo que se espera a que vuelva antes de ganar por abandono
  },
};

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

// Objeto vivo y modificable (el simulador puede calibrar valores en tiempo de ejecución).
export const PARAMS = clone(DEFAULTS);

export function getParams() {
  return PARAMS;
}

/** Sustituye valores de PARAMS por los de `overrides` (fusión profunda). Para calibrar. */
export function setParamOverrides(overrides) {
  const merge = (target, src) => {
    for (const k of Object.keys(src)) {
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k])) merge(target[k], src[k]);
      else target[k] = src[k];
    }
  };
  merge(PARAMS, overrides);
}

export function resetParams() {
  const fresh = clone(DEFAULTS);
  for (const k of Object.keys(PARAMS)) delete PARAMS[k];
  Object.assign(PARAMS, fresh);
}
