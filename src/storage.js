// Acceso a localStorage según specs/001-juego-castillos-turnos/contracts/storage.md.
// Cada valor se guarda envuelto como { version, data }. Si algo falla, el juego sigue sin persistir.

export const KEYS = {
  profile: 'jct.profile.v1',
  history: 'jct.history.v1',
  achievements: 'jct.achievements.v1',
  settings: 'jct.settings.v1',
  progress: 'jct.progress.v1',
};

const VERSION = 1;
let warned = false;
let memory = null; // respaldo en memoria si no hay localStorage

function backend() {
  try {
    const ls = globalThis.localStorage;
    if (!ls) throw new Error('sin localStorage');
    const probe = '__jct_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    if (!warned) {
      warned = true;
      console.warn('Los datos no se guardarán: localStorage no está disponible.');
    }
    if (!memory) {
      const m = new Map();
      memory = {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        key: (i) => [...m.keys()][i] ?? null,
        get length() {
          return m.size;
        },
      };
    }
    return memory;
  }
}

/** Lee un valor; si no existe, está dañado o es de otra versión, devuelve `fallback`. */
export function load(key, fallback) {
  try {
    const raw = backend().getItem(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== VERSION || !('data' in parsed)) return fallback;
    return parsed.data;
  } catch {
    return fallback;
  }
}

export function save(key, data) {
  try {
    backend().setItem(key, JSON.stringify({ version: VERSION, data }));
    return true;
  } catch {
    return false;
  }
}

/** Borra todas las claves jct.* («Borrar datos guardados»). */
export function clearAll() {
  const b = backend();
  const toRemove = [];
  for (let i = 0; i < b.length; i++) {
    const k = b.key(i);
    if (k && k.startsWith('jct.')) toRemove.push(k);
  }
  toRemove.forEach((k) => b.removeItem(k));
  return toRemove.length;
}
