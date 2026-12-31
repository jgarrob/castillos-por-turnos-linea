// Una partida en línea entre dos personas (spec 003, protocol.md «Inicio de partida» y «Partida»).
//
// Modelo anti-trampas (research §1): SIMULACIÓN DETERMINISTA REPLICADA. Los dos navegadores ejecutan el
// mismo motor de reglas y solo se intercambian ACCIONES. Cada cliente valida cada acción del otro con sus
// propias reglas y compara una huella del estado tras cada acción: si difieren, la partida se detiene.
// La semilla la acuerdan los dos con compromiso y revelado, así que ninguno controla el azar.
//
// Este archivo no importa nada de src/ui/: la interfaz se engancha con eventos.

import { encode, validate, RULE_VERSION } from './protocol.js';
import { createGame } from '../rules/state.js';
import { applyAction, endTurn } from '../rules/actions.js';
import { startTurn } from '../rules/turn.js';
import { fingerprint, hash53, replayActions } from '../rules/fingerprint.js';
import { resignGame, desyncGame } from '../rules/scoring.js';
import { KINGS, normalizeKing } from '../rules/state.js';
import { getParams } from '../rules/params.js';

const MAX_DESCARTADOS = 20;       // más de 20 mensajes inválidos en 10 s cierran la sesión
const VENTANA_DESCARTE = 10000;

/** 32 bits aleatorios. Usa la API criptográfica del navegador; solo si no existe cae a Math.random. */
function aleatorio32() {
  const b = new Uint32Array(1);
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b); // se llama SOBRE crypto (si no, «Illegal invocation»)
  else b[0] = Math.floor(Math.random() * 4294967296);
  return b[0] >>> 0;
}
function sal() { return aleatorio32().toString(16).padStart(8, '0') + aleatorio32().toString(16).padStart(8, '0'); }
/** Compromiso: no revela el valor, pero impide cambiarlo después. */
export function commitment(valor, salt) { return hash53(`jct|${valor}|${salt}`, 7) + hash53(`${salt}|${valor}|jct`, 13); }

/**
 * Crea la sesión. `conn` es la conexión directa con la otra persona (interfaz común de transporte).
 * `role`: 'challenger' o 'accepter' (solo decide quién envía primero, nunca el azar).
 * `names`: { local, remote }. `king`: rey elegido por la persona local.
 */
export function createSession({ conn, role, names, king = 'treasurer', sessionId = 'sesion', ahora = () => Date.now(), timers = { setInterval: (...a) => setInterval(...a), clearInterval: (...a) => clearInterval(...a), setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a) }, aleatorio = aleatorio32 }) {
  const p = getParams().online || {};
  const LATIDO = (p.heartbeatSeconds ?? 5) * 1000;
  const MUERTO = (p.deadSeconds ?? 15) * 1000;
  const GRACIA = (p.graceSeconds ?? 90) * 1000;

  const listeners = {};
  const on = (e, f) => { (listeners[e] = listeners[e] || []).push(f); return api; };
  const emit = (e, ...a) => (listeners[e] || []).forEach((f) => { try { f(...a); } catch (x) { console.warn('listener', e, x); } });

  const s = {
    phase: 'handshake',       // handshake → prep → playing ⇄ paused → ended
    state: null,              // GameState (mi propia copia)
    local: null,              // 0 o 1
    seed: null,
    seq: 0,                   // próxima acción esperada
    actions: [],              // registro [{...acción, player}]
    pending: null,            // acción propia enviada y aún sin ack { seq, action, fp }
    peerFp: null,
    myNum: null, mySalt: null, theirCommit: null, theirNum: null,
    myKing: normalizeKing(king), myKingSalt: null, theirKingCommit: null, theirKing: null,
    lastRx: ahora(),
    pausedAt: null,
    descartes: [],
    rematch: { mine: false, theirs: false },
    ended: false,
  };
  let latido = null;
  let gracia = null;
  let n = 0;

  const enviar = (m) => { try { if (conn && conn.open) conn.send(JSON.parse(encode(m))); return true; } catch { return false; } };

  function descartar(motivo) {
    const t = ahora();
    s.descartes = s.descartes.filter((x) => t - x < VENTANA_DESCARTE);
    s.descartes.push(t);
    emit('discarded', motivo);
    if (s.descartes.length > MAX_DESCARTADOS) terminar('too-many-bad-messages');
  }

  /* ---------------- Acuerdo de semilla ---------------- */
  function empezarAcuerdo() {
    s.myNum = aleatorio() >>> 0;
    s.mySalt = sal();
    s.myKingSalt = sal();
    // El compromiso de la semilla y el del rey se envían a la vez: ninguno puede elegir tras ver al otro
    enviar({ t: 'commit', h: commitment(s.myNum, s.mySalt) });
    enviar({ t: 'king', commit: commitment(s.myKing, s.myKingSalt) });
  }
  function intentarRevelar() {
    // Solo se revela si yo ya me he comprometido y ya conozco los dos compromisos del otro
    if (s.myNum != null && s.theirCommit && s.theirKingCommit && !s._revelado) {
      s._revelado = true;
      enviar({ t: 'reveal', n: s.myNum, salt: s.mySalt });
      enviar({ t: 'king-reveal', king: s.myKing, salt: s.myKingSalt });
    }
  }
  function intentarEmpezar() {
    if (s.theirNum == null || s.theirKing == null || s.state) return;
    s.seed = (s.myNum ^ s.theirNum) >>> 0;
    // Quién es el jugador 0: se decide por el orden de los números revelados, nunca por el rol de red
    // (así no hay ventaja por ser quien retó)
    s.local = s.myNum < s.theirNum ? 0 : (s.myNum > s.theirNum ? 1 : (role === 'challenger' ? 0 : 1));
    const nombres = s.local === 0 ? [names.local, names.remote] : [names.remote, names.local];
    const reyes = s.local === 0 ? [s.myKing, s.theirKing] : [s.theirKing, s.myKing];
    s.state = createGame({ mode: 'online', seed: s.seed, names: nombres, kings: reyes, online: { local: s.local, sessionId } });
    s.phase = 'prep';
    // OJO: no se borra s.peerFp: el `ready` del otro puede haber llegado ya (en una red real es habitual)
    enviar({ t: 'ready', fp: fingerprint(s.state) });
    emit('prepared', { seed: s.seed, local: s.local, kings: reyes });
    comprobarListos();
  }
  function comprobarListos() {
    if (s.phase !== 'prep' || !s.state || s.peerFp == null) return;
    if (s.peerFp !== fingerprint(s.state)) return desincronizar(0, fingerprint(s.state), s.peerFp);
    s.phase = 'playing';
    activarLatido();
    const eventos = startTurn(s.state).events; // primer turno, igual en los dos clientes
    emit('started', { state: s.state, local: s.local, startEvents: eventos });
    emit('turn', { ...turnoActual(), startEvents: eventos });
  }

  /* ---------------- Acciones ---------------- */
  function turnoActual() { return { player: s.state.currentPlayer, mine: s.state.currentPlayer === s.local }; }

  function aplicarLocal(action, jugador) {
    // El motor valida y resuelve; aquí solo se acompaña con endTurn cuando la partida sigue y se ARRANCA el
    // turno siguiente de inmediato (cobro, comida, precios, eventos). Se hace igual en los dos clientes, así la
    // huella se toma siempre en el mismo punto y la reconexión compara estados equivalentes.
    const res = applyAction(s.state, { ...action, player: jugador });
    if (res.ok && s.state.phase !== 'ended') {
      endTurn(s.state);
      if (s.state.phase !== 'ended') res.nextTurnEvents = startTurn(s.state).events;
    }
    return res;
  }

  /** La persona local hace una acción en su turno. Devuelve { ok, reason }. */
  function sendAction(action) {
    if (s.phase !== 'playing') return { ok: false, reason: 'La partida no está en marcha.' };
    if (s.pending) return { ok: false, reason: 'Espera a que tu rival confirme tu última acción.' };
    if (s.state.currentPlayer !== s.local) return { ok: false, reason: 'No es tu turno: espera a que juegue tu rival.' };
    const antes = JSON.parse(JSON.stringify(s.state));
    const res = aplicarLocal(action, s.local);
    if (!res.ok) { s.state = antes; return { ok: false, reason: res.reason }; }
    const accion = { ...action, player: s.local };
    const fp = fingerprint(s.state);
    s.pending = { seq: s.seq, action: accion, fp };
    s.pendingEvents = res.nextTurnEvents || [];
    s.actions.push(accion);
    enviar({ t: 'action', seq: s.seq, player: s.local, action: accion, fp });
    s.seq++;
    emit('local-action', { action: accion, result: res });
    emit('state', s.state);
    if (s.state.phase === 'ended') terminarPartida(); // el fin se confirma con el ack
    return { ok: true, result: res };
  }

  function recibirAccion(m) {
    if (s.phase !== 'playing' && s.phase !== 'paused') return descartar('acción fuera de fase');
    if (m.seq !== s.seq) { enviar({ t: 'reject', seq: m.seq, reason: 'Acción repetida o fuera de orden.' }); return descartar('seq'); }
    if (m.player === s.local || m.player !== s.state.currentPlayer) {
      enviar({ t: 'reject', seq: m.seq, reason: 'No es el turno de esa persona.' });
      return descartar('turno');
    }
    const antes = JSON.parse(JSON.stringify(s.state));
    const res = aplicarLocal(m.action, m.player);
    if (!res.ok) {
      s.state = antes;
      enviar({ t: 'reject', seq: m.seq, reason: res.reason });
      emit('rival-rejected', { reason: res.reason });
      return;
    }
    const miFp = fingerprint(s.state);
    s.actions.push({ ...m.action, player: m.player });
    s.seq++;
    if (miFp !== m.fp) {
      enviar({ t: 'ack', seq: m.seq, fp: miFp });
      return desincronizar(m.seq, miFp, m.fp);
    }
    enviar({ t: 'ack', seq: m.seq, fp: miFp });
    emit('remote-action', { action: m.action, result: res });
    emit('state', s.state);
    if (s.state.phase === 'ended') terminarPartida(); else emit('turn', { ...turnoActual(), startEvents: res.nextTurnEvents || [] });
  }

  function recibirAck(m) {
    if (!s.pending || m.seq !== s.pending.seq) return descartar('ack inesperado');
    if (m.fp !== s.pending.fp) return desincronizar(m.seq, s.pending.fp, m.fp);
    const ev = s.pendingEvents || [];
    s.pending = null; s.pendingEvents = null;
    emit('confirmed', { seq: m.seq });
    if (s.state.phase !== 'ended') emit('turn', { ...turnoActual(), startEvents: ev });
  }

  function recibirReject(m) {
    // El rival considera inválida una acción que yo di por buena: las reglas de los dos no coinciden
    if (s.pending && m.seq === s.pending.seq) desincronizar(m.seq, s.pending.fp, 'rechazada: ' + String(m.reason).slice(0, 60));
  }

  /* ---------------- Discrepancias y fin ---------------- */
  function desincronizar(seq, mine, theirs) {
    if (s.ended) return;
    enviar({ t: 'desync', seq, mine: String(mine), theirs: String(theirs) });
    if (s.state && s.state.phase !== 'ended') desyncGame(s.state);
    emit('desync', { seq, mine, theirs, actions: s.actions.slice() });
    terminar('desync');
  }

  function terminarPartida() {
    emit('ended', { result: s.state.result, reason: s.state.result.reason, state: s.state });
    parar();
    s.phase = 'ended';
    s.ended = false; // permite la revancha
  }

  function terminar(motivo) {
    if (s.ended) return;
    s.ended = true;
    s.phase = 'ended';
    parar();
    emit('closed', { reason: motivo });
  }

  function parar() { timers.clearInterval(latido); timers.clearTimeout(gracia); latido = null; gracia = null; }

  /* ---------------- Latido, desconexión y abandono ---------------- */
  function activarLatido() {
    timers.clearInterval(latido);
    latido = timers.setInterval(() => {
      if (s.phase !== 'playing' && s.phase !== 'paused') return;
      enviar({ t: 'ping', n: ++n });
      if (s.phase === 'playing' && ahora() - s.lastRx > MUERTO) pausar('sin latido');
    }, LATIDO);
  }
  function pausar(motivo) {
    if (s.phase !== 'playing') return;
    s.phase = 'paused';
    s.pausedAt = ahora();
    emit('peer-gone', { motivo, graceMs: GRACIA });
    timers.clearTimeout(gracia);
    gracia = timers.setTimeout(() => { if (s.phase === 'paused') abandonoRival(); }, GRACIA);
  }
  function abandonoRival() {
    if (!s.state || s.state.phase === 'ended') return;
    resignGame(s.state, 1 - s.local);
    emit('state', s.state);
    terminarPartida();
  }
  function reanudar(nuevaConn) {
    if (s.phase !== 'paused') return false;
    conn = nuevaConn;
    cablear();
    timers.clearTimeout(gracia);
    s.lastRx = ahora();
    s.phase = 'playing';
    enviar({ t: 'sync-req', from: s.seq });
    emit('peer-back', {});
    return true;
  }

  function recibirSyncReq(m) {
    if (!Number.isInteger(m.from) || m.from < 0 || m.from > s.actions.length) return descartar('sync');
    enviar({ t: 'sync', actions: s.actions.slice(m.from), fp: fingerprint(s.state) });
  }
  function recibirSync(m) {
    // Reproduce las acciones que me faltaban y comprueba la huella final con la del otro
    try {
      for (const a of m.actions) {
        const res = aplicarLocal(a, a.player);
        if (!res.ok) return desincronizar(s.seq, fingerprint(s.state), 'sync-inválido');
        s.actions.push({ ...a }); s.seq++;
      }
    } catch { return desincronizar(s.seq, fingerprint(s.state), 'sync-error'); }
    if (fingerprint(s.state) !== m.fp) return desincronizar(s.seq, fingerprint(s.state), m.fp);
    s.pending = null;
    emit('state', s.state);
    emit('turn', turnoActual());
  }

  function resign() {
    enviar({ t: 'resign' });
    if (s.state && s.state.phase !== 'ended') { resignGame(s.state, s.local); emit('state', s.state); terminarPartida(); }
    else terminar('resign');
  }

  /* ---------------- Revancha ---------------- */
  function proponerRevancha() { s.rematch.mine = true; enviar({ t: 'rematch', id: sessionId }); revisarRevancha(); }
  function revisarRevancha() { if (s.rematch.mine && s.rematch.theirs) emit('rematch', { sessionId }); }

  /* ---------------- Recepción ---------------- */
  function alRecibir(raw) {
    const v = validate(raw);
    if (!v.ok) {
      if (v.error === 'bad-version') emit('error', 'bad-version');
      return descartar(v.error);
    }
    s.lastRx = ahora();
    if (s.phase === 'paused') { s.phase = 'playing'; timers.clearTimeout(gracia); emit('peer-back', {}); }
    const m = v.msg;
    switch (m.t) {
      case 'commit': if (s.theirCommit) return descartar('commit repetido'); s.theirCommit = m.h; intentarRevelar(); break;
      case 'king': if (s.theirKingCommit) return descartar('king repetido'); s.theirKingCommit = m.commit; intentarRevelar(); break;
      case 'reveal':
        if (!s.theirCommit || s.theirNum != null) return descartar('reveal inesperado');
        if (!Number.isInteger(m.n) || m.n < 0 || m.n > 4294967295 || commitment(m.n, m.salt) !== s.theirCommit) { emit('error', 'bad-reveal'); return terminar('bad-reveal'); }
        s.theirNum = m.n >>> 0; intentarEmpezar(); break;
      case 'king-reveal':
        if (!s.theirKingCommit || s.theirKing != null) return descartar('king-reveal inesperado');
        if (!KINGS.includes(m.king) || commitment(m.king, m.salt) !== s.theirKingCommit) { emit('error', 'bad-reveal'); return terminar('bad-reveal'); }
        s.theirKing = m.king; intentarEmpezar(); break;
      case 'ready': s.peerFp = m.fp; if (s.state) comprobarListos(); break;
      case 'action': recibirAccion(m); break;
      case 'ack': recibirAck(m); break;
      case 'reject': recibirReject(m); break;
      case 'desync': if (s.state && s.state.phase !== 'ended') desyncGame(s.state); emit('desync', { seq: m.seq, mine: m.theirs, theirs: m.mine, actions: s.actions.slice() }); terminar('desync'); break;
      case 'resign': if (s.state && s.state.phase !== 'ended') { resignGame(s.state, 1 - s.local); emit('state', s.state); terminarPartida(); } break;
      case 'sync-req': recibirSyncReq(m); break;
      case 'sync': recibirSync(m); break;
      case 'ping': enviar({ t: 'pong', n: m.n }); break;
      case 'pong': break;
      case 'rematch': s.rematch.theirs = true; revisarRevancha(); break;
      case 'rematch-ok': s.rematch.theirs = true; revisarRevancha(); break;
      default: descartar('tipo no esperado en partida');
    }
  }
  function cablear() {
    conn.onMessage(alRecibir);
    conn.onClose(() => {
      if (s.phase === 'playing') pausar('conexión cerrada');
      else if (s.phase === 'handshake' || s.phase === 'prep') terminar('conexión cerrada');
    });
  }

  const api = {
    on,
    // Primero se sortea y se compromete, y solo después se escucha: así un mensaje que ya hubiera llegado
    // (el otro puede arrancar antes) encuentra siempre mis valores listos.
    start() { empezarAcuerdo(); cablear(); intentarRevelar(); },
    sendAction,
    resign,
    rematch: proponerRevancha,
    resume: reanudar,
    close() { parar(); try { conn && conn.close(); } catch { /* ya cerrada */ } s.ended = true; },
    get state() { return s.state; },
    get local() { return s.local; },
    get phase() { return s.phase; },
    get seed() { return s.seed; },
    get actions() { return s.actions.slice(); },
    get fingerprint() { return s.state ? fingerprint(s.state) : null; },
    get pending() { return !!s.pending; },
    get myTurn() { return !!(s.state && s.phase === 'playing' && s.state.currentPlayer === s.local && !s.pending); },
    get peerKing() { return s.theirKing; },
  };
  return api;
}
