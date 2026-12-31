// Protocolo entre navegadores (spec 003, contracts/protocol.md). Nada de lo recibido se da por bueno:
// todo mensaje se valida contra su esquema antes de usarse y lo que no cumple se descarta.

export const PROTOCOL_VERSION = 1;
export const RULE_VERSION = 'r2-0.1';
export const MAX_BYTES = 4096;

const OBLIGATORIOS = {
  hello: { name: 'string', ruleVersion: 'string' },
  roster: { players: 'array' },
  ping: { n: 'number' },
  pong: { n: 'number' },
  bye: {},
  challenge: { id: 'string', name: 'string', ruleVersion: 'string' },
  accept: { id: 'string' },
  decline: { id: 'string' },
  cancel: { id: 'string' },
  commit: { h: 'string' },
  reveal: { n: 'number', salt: 'string' },
  king: { commit: 'string' },
  'king-reveal': { king: 'string', salt: 'string' },
  ready: { fp: 'string' },
  action: { seq: 'number', player: 'number', action: 'object', fp: 'string' },
  ack: { seq: 'number', fp: 'string' },
  reject: { seq: 'number', reason: 'string' },
  resign: {},
  desync: { seq: 'number', mine: 'string', theirs: 'string' },
  'sync-req': { from: 'number' },
  sync: { actions: 'array', fp: 'string' },
  rematch: { id: 'string' },
  'rematch-ok': { id: 'string' },
};

export const TYPES = Object.keys(OBLIGATORIOS);

function tipo(v) {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  return typeof v;
}

/** Serializa un mensaje con la versión del protocolo. */
export function encode(msg) {
  return JSON.stringify({ v: PROTOCOL_VERSION, ...msg });
}

/**
 * Valida un mensaje recibido (objeto o texto). Devuelve { ok, msg, error }.
 * Errores: 'too-big', 'bad-json', 'bad-shape', 'bad-version', 'unknown-type', 'bad-field:<campo>'.
 */
export function validate(raw) {
  let msg = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_BYTES) return { ok: false, error: 'too-big' };
    try { msg = JSON.parse(raw); } catch { return { ok: false, error: 'bad-json' }; }
  } else if (raw && typeof raw === 'object') {
    let largo;
    try { largo = JSON.stringify(raw).length; } catch { return { ok: false, error: 'bad-json' }; }
    if (largo > MAX_BYTES) return { ok: false, error: 'too-big' };
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { ok: false, error: 'bad-shape' };
  if (msg.v !== PROTOCOL_VERSION) return { ok: false, error: 'bad-version' };
  if (!Object.prototype.hasOwnProperty.call(OBLIGATORIOS, msg.t)) return { ok: false, error: 'unknown-type' };
  const esquema = OBLIGATORIOS[msg.t];
  for (const [campo, t] of Object.entries(esquema)) {
    const v = msg[campo];
    if (tipo(v) !== t) return { ok: false, error: `bad-field:${campo}` };
    if (t === 'number' && !Number.isFinite(v)) return { ok: false, error: `bad-field:${campo}` };
    if (t === 'string' && v.length > 200) return { ok: false, error: `bad-field:${campo}` };
  }
  if (typeof msg.name === 'string' && [...msg.name].length > 16) return { ok: false, error: 'bad-field:name' };
  // Se copian solo los campos conocidos: lo demás se ignora
  const limpio = { v: msg.v, t: msg.t };
  for (const campo of Object.keys(esquema)) limpio[campo] = msg[campo];
  for (const opc of ['reason', 'fp']) if (!(opc in limpio) && typeof msg[opc] === 'string' && msg[opc].length <= 200) limpio[opc] = msg[opc];
  return { ok: true, msg: limpio };
}

/** Textos para el jugador de los códigos de error del contrato. */
export const AVISOS = {
  'bad-version': 'Esta persona usa otra versión del juego.',
  'bad-reveal': 'Se detectó una trampa al acordar la partida.',
  desync: 'Los dos juegos no coinciden; la partida se ha detenido.',
  'peer-gone': 'Tu rival se ha desconectado. Se le espera un tiempo.',
  'service-down': 'No se puede jugar en línea ahora. Prueba otro modo.',
  busy: 'Esa persona ya está jugando.',
};
