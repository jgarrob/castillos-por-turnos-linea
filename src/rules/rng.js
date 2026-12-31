// Generador aleatorio con semilla (mulberry32). Todo el azar del núcleo sale de aquí.
// Las funciones con `state` leen y modifican `state.rngState` (serializable).

export function seedToState(seed) {
  return seed >>> 0;
}

/** Siguiente número en [0,1). Modifica state.rngState. */
export function next(state) {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Entero uniforme en [a, b], ambos incluidos. */
export function int(state, a, b) {
  return a + Math.floor(next(state) * (b - a + 1));
}

/** Decimal uniforme en [a, b). */
export function float(state, a, b) {
  return a + next(state) * (b - a);
}

export function chance(state, p) {
  return next(state) < p;
}

export function pick(state, list) {
  return list[Math.floor(next(state) * list.length)];
}

/** Generador independiente con su propio estado (para la IA y las herramientas). */
export function makeRng(seed) {
  const s = { rngState: seedToState(seed) };
  return {
    next: () => next(s),
    int: (a, b) => int(s, a, b),
    float: (a, b) => float(s, a, b),
    chance: (p) => chance(s, p),
    pick: (list) => pick(s, list),
  };
}
