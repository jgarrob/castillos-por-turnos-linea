// Sala y retos (spec 003, research §3 y protocol.md «Sala» y «Reto»).
//
// Sin servidor propio no hay listado de conectados, así que el PRIMER cliente que reserva el id de la sala
// actúa de «ancla de presencia»: los demás se conectan a ella, se anuncian con su nombre y reciben la lista.
// El ancla NO es un árbitro: las partidas van directas entre las dos personas y no pasan por ella.
// Si el ancla desaparece, otro cliente reserva la sala y los demás se reconectan.

import { encode, validate, PROTOCOL_VERSION, RULE_VERSION } from './protocol.js';
import { cleanName, uniqueName } from './names.js';
import { getParams } from '../rules/params.js';

// Identificador de la sala en el servicio público. Es fijo para que todas las personas que abran ESTA versión del juego
// coincidan, y lleva un sufijo aleatorio para que sea difícil que otra aplicación del mismo servicio lo tenga ocupado.
// Una versión de reglas distinta no comparte sala porque se rechaza en el saludo (RULE_VERSION).
const ESPERA_SALA = (globalThis.__JCT_ESPERA_SALA ?? 1500);
export const LOBBY_ID = 'jct-castillos-sala-ab64c59d6766';
export const MAX_PLAYERS = 40;

function aleatorio(n = 8) {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(n);
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes); // se llama SOBRE crypto
  else for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

/**
 * Entra en la sala. `crear(id)` devuelve un transporte nuevo (con el id indicado o uno al azar).
 * Devuelve el objeto de la sala. Eventos con `on(evento, fn)`:
 *   roster(lista)  lost(motivo)  challenge({id,from,name})  challengeResult({id,state})
 *   duel({id,conn,opponent,role})  error(código)
 */
export async function joinLobby({ name, crear, ahora = () => Date.now(), timers = { setInterval: (...a) => setInterval(...a), clearInterval: (...a) => clearInterval(...a), setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a) } }) {
  const limpio = cleanName(name);
  if (!limpio.ok) throw Object.assign(new Error(limpio.error), { type: 'bad-name' });
  const p = getParams().online || {};
  const CAD = (p.challengeSeconds ?? 60) * 1000;
  const LATIDO = (p.heartbeatSeconds ?? 5) * 1000;
  const MUERTO = (p.deadSeconds ?? 15) * 1000;

  const listeners = {};
  const on = (e, f) => { (listeners[e] = listeners[e] || []).push(f); return api; };
  const emit = (e, ...a) => (listeners[e] || []).forEach((f) => { try { f(...a); } catch (x) { console.warn('listener', e, x); } });

  const yo = { id: null, name: limpio.name, status: 'free', ruleVersion: RULE_VERSION };
  let miTransporte = null;       // transporte propio (para el que se reciben conexiones directas)
  let anclaTransporte = null;    // si soy ancla, el transporte con el id de la sala
  let esAncla = false;
  let hacia = null;              // conexión hacia el ancla (si no soy ancla)
  const presentes = new Map();   // id -> { id, name, status, ruleVersion, lastSeen, conn? }
  const retos = new Map();       // id -> { id, from, to, state, createdAt, timer }
  let cerrado = false;
  let latidoTimer = null;
  let n = 0;
  let descartados = 0;

  const enviar = (conn, m) => { try { if (conn && conn.open) conn.send(JSON.parse(encode(m))); } catch { /* conexión caída */ } };

  // Tras aceptarse un reto, la conexión pasa a la partida. Hasta que la sesión se registre
  // (quien elige rey más tarde) se guardan los mensajes que llegan, para no perderlos.
  const enDuelo = new WeakMap(); // conn -> { buf, f }
  function puente(conn) {
    const st = { buf: [], f: null };
    enDuelo.set(conn, st);
    return {
      get peer() { return conn.peer; },
      get open() { return conn.open; },
      send: (m) => conn.send(m),
      onMessage(f) { st.f = f; const q = st.buf.splice(0); for (const m of q) f(m); },
      onClose: (f) => conn.onClose(f),
      close: () => conn.close(),
    };
  }
  function aPartida(conn, raw) {
    const st = enDuelo.get(conn);
    if (!st) return false;
    if (st.f) st.f(raw); else st.buf.push(raw);
    return true;
  }

  function lista() {
    const todos = [{ id: yo.id, name: yo.name, status: yo.status, ruleVersion: yo.ruleVersion, lastSeen: ahora() }, ...presentes.values()];
    const base = todos.map((x) => ({ id: x.id, name: x.name, status: x.status, ruleVersion: x.ruleVersion, lastSeen: x.lastSeen }));
    return base.map((x) => ({ ...x, displayName: uniqueName(x.name, x.id, base) }));
  }
  function difundir() {
    const players = lista().map(({ id, name, status, ruleVersion }) => ({ id, name, status, ruleVersion }));
    emit('roster', lista());
    if (esAncla) for (const x of presentes.values()) enviar(x.conn, { t: 'roster', players });
  }
  function aviso(motivo) { emit('error', motivo); }

  /* ---------- conexiones directas (retos y partidas) ---------- */
  function aceptarDirecta(conn) {
    let handled = false;
    conn.onMessage((raw) => {
      if (aPartida(conn, raw)) return;
      const v = validate(raw);
      if (!v.ok) { descartados++; return; }
      const m = v.msg;
      if (m.t === 'challenge' && !handled) {
        handled = true;
        if (yo.status !== 'free' || m.ruleVersion !== RULE_VERSION) {
          enviar(conn, { t: 'decline', id: m.id, reason: yo.status !== 'free' ? 'busy' : 'bad-version' });
          conn.close();
          return;
        }
        // Reto cruzado: si yo ya le había retado, gana el de id menor
        const mio = [...retos.values()].find((r) => r.from === yo.id && r.to === conn.peer && r.state === 'pending');
        if (mio) {
          if (mio.id < m.id) { enviar(conn, { t: 'decline', id: m.id, reason: 'crossed' }); conn.close(); return; }
          cancelarReto(mio, 'cancelled');
        }
        const r = { id: m.id, from: conn.peer, to: yo.id, state: 'pending', createdAt: ahora(), conn };
        retos.set(r.id, r);
        yo.status = 'challenged';
        r.timer = timers.setTimeout(() => { if (r.state === 'pending') { r.state = 'expired'; yo.status = 'free'; enviar(conn, { t: 'decline', id: r.id, reason: 'no' }); emit('challengeResult', { id: r.id, state: 'expired' }); difundirEstado(); } }, CAD);
        emit('challenge', { id: r.id, from: conn.peer, name: m.name, conn, accept: () => responder(r, true), decline: () => responder(r, false) });
        conn.onClose(() => { if (r.state === 'pending') { r.state = 'cancelled'; yo.status = 'free'; emit('challengeResult', { id: r.id, state: 'cancelled' }); difundirEstado(); } });
        difundirEstado();
        return;
      }
      if (m.t === 'cancel') { const r = retos.get(m.id); if (r && r.state === 'pending') { cancelarReto(r, 'cancelled', true); } }
    });
  }
  function responder(r, acepta) {
    if (r.state !== 'pending') return;
    timers.clearTimeout(r.timer);
    if (acepta) {
      r.state = 'accepted';
      yo.status = 'playing';
      enviar(r.conn, { t: 'accept', id: r.id });
      emit('challengeResult', { id: r.id, state: 'accepted' });
      emit('duel', { id: r.id, conn: puente(r.conn), opponent: { id: r.from }, role: 'accepter' });
    } else {
      r.state = 'declined';
      yo.status = 'free';
      enviar(r.conn, { t: 'decline', id: r.id, reason: 'no' });
      emit('challengeResult', { id: r.id, state: 'declined' });
      r.conn.close();
    }
    difundirEstado();
  }
  function cancelarReto(r, estado, remoto = false) {
    timers.clearTimeout(r.timer);
    r.state = estado;
    if (r.to === yo.id) yo.status = 'free';
    if (!remoto && r.conn) { enviar(r.conn, { t: 'cancel', id: r.id }); }
    emit('challengeResult', { id: r.id, state: estado });
    difundirEstado();
  }

  /* ---------- presencia ---------- */
  function difundirEstado() {
    if (esAncla) difundir();
    else enviar(hacia, { t: 'hello', name: yo.name, ruleVersion: RULE_VERSION, status: yo.status });
    emit('roster', lista());
  }
  function registrarCliente(conn) {
    conn.onMessage((raw) => {
      const v = validate(raw);
      if (!v.ok) { descartados++; return; }
      const m = v.msg;
      if (m.t === 'hello') {
        const c = limpiarNombre(m.name);
        if (!c) { descartados++; return; }
        if (!presentes.has(conn.peer) && presentes.size + 1 >= MAX_PLAYERS) { enviar(conn, { t: 'bye' }); conn.close(); return; }
        const estado = ['free', 'playing', 'challenged'].includes(raw.status) ? raw.status : 'free';
        presentes.set(conn.peer, { id: conn.peer, name: c, status: estado, ruleVersion: m.ruleVersion, lastSeen: ahora(), conn });
        difundir();
      } else if (m.t === 'ping') {
        const x = presentes.get(conn.peer); if (x) x.lastSeen = ahora();
        enviar(conn, { t: 'pong', n: m.n });
      } else if (m.t === 'bye') {
        presentes.delete(conn.peer); conn.close(); difundir();
      }
    });
    conn.onClose(() => { if (presentes.delete(conn.peer)) difundir(); });
  }
  function limpiarNombre(raw) { const c = cleanName(raw); return c.ok ? c.name : null; }

  /* ---------- entrada a la sala ---------- */
  async function entrar() {
    miTransporte = crear(null);
    yo.id = await miTransporte.open();
    miTransporte.onConnection(aceptarDirecta);
    // ¿ya hay un ancla? si la sala está libre, la reservo yo. Si el servicio dice que está ocupada pero
    // no responde (el ancla acaba de irse y su id sigue reservado unos segundos), se reintenta.
    let ultimo = null;
    for (let i = 0; i < 5; i++) {
      try {
        anclaTransporte = crear(LOBBY_ID);
        await anclaTransporte.open();
        esAncla = true;
        anclaTransporte.onConnection(registrarCliente);
        difundir();
        latidoTimer = timers.setInterval(barrer, LATIDO);
        return;
      } catch (e) {
        anclaTransporte = null;
        if (!e || e.type !== 'unavailable-id') throw e;
      }
      try { await conectarAncla(); return; } catch (e) {
        ultimo = e;
        if (!e || e.type !== 'peer-unavailable') throw e;
      }
      await new Promise((r) => setTimeout(r, ESPERA_SALA));
    }
    throw ultimo;
  }
  async function conectarAncla() {
    hacia = await miTransporte.connect(LOBBY_ID);
    hacia.onMessage((raw) => {
      const v = validate(raw);
      if (!v.ok) { descartados++; return; }
      const m = v.msg;
      if (m.t === 'roster') {
        presentes.clear();
        for (const x of m.players) if (x.id !== yo.id) presentes.set(x.id, { id: x.id, name: limpiarNombre(x.name) || '?', status: x.status, ruleVersion: String(x.ruleVersion || ''), lastSeen: ahora() });
        emit('roster', lista());
      } else if (m.t === 'pong') { ultimoPong = ahora(); }
    });
    hacia.onClose(() => { if (!cerrado) perdidaAncla(); });
    enviar(hacia, { t: 'hello', name: yo.name, ruleVersion: RULE_VERSION });
    ultimoPong = ahora();
    latidoTimer = timers.setInterval(() => { enviar(hacia, { t: 'ping', n: ++n }); if (ahora() - ultimoPong > MUERTO) perdidaAncla(); }, LATIDO);
  }
  let ultimoPong = 0;
  let reintentando = false;
  async function perdidaAncla() {
    if (cerrado || reintentando) return;
    reintentando = true;
    timers.clearInterval(latidoTimer);
    presentes.clear();
    emit('lost', 'anchor');
    // se intenta reservar la sala; si otro ya lo hizo, me conecto a él
    for (let i = 0; i < 5 && !cerrado; i++) {
      try {
        anclaTransporte = crear(LOBBY_ID);
        await anclaTransporte.open();
        esAncla = true; hacia = null;
        anclaTransporte.onConnection(registrarCliente);
        latidoTimer = timers.setInterval(barrer, LATIDO);
        difundir();
        reintentando = false;
        return;
      } catch (e) {
        anclaTransporte = null;
        if (e && e.type === 'unavailable-id') { try { await conectarAncla(); reintentando = false; return; } catch { /* aún no está lista */ } }
      }
      await new Promise((r) => timers.setTimeout(r, 400 * (i + 1)));
    }
    reintentando = false;
    aviso('service-down');
  }
  function barrer() {
    // el ancla retira a quien no da señales de vida
    const t = ahora();
    let cambio = false;
    for (const [id, x] of presentes) if (t - x.lastSeen > MUERTO) { presentes.delete(id); try { x.conn && x.conn.close(); } catch { /* ya cerrada */ } cambio = true; }
    if (cambio) difundir();
  }

  /* ---------- API ---------- */
  const api = {
    on,
    get id() { return yo.id; },
    get isAnchor() { return esAncla; },
    get discarded() { return descartados; },
    get name() { return yo.name; },
    players: () => lista(),
    setStatus(s) { yo.status = s; difundirEstado(); },
    /** Envía un reto a `peerId`. Devuelve una promesa con el resultado del reto. */
    async challenge(peerId) {
      const objetivo = lista().find((x) => x.id === peerId);
      if (!objetivo) throw Object.assign(new Error('Esa persona ya no está en la sala.'), { type: 'gone' });
      if (objetivo.status !== 'free') throw Object.assign(new Error('Esa persona ya está jugando.'), { type: 'busy' });
      if (objetivo.ruleVersion !== RULE_VERSION) throw Object.assign(new Error('Esta persona usa otra versión del juego.'), { type: 'bad-version' });
      if (yo.status !== 'free') throw Object.assign(new Error('Ya tienes un reto o una partida en curso.'), { type: 'busy' });
      const conn = await miTransporte.connect(peerId);
      const id = aleatorio(12);
      const r = { id, from: yo.id, to: peerId, state: 'pending', createdAt: ahora(), conn };
      retos.set(id, r);
      yo.status = 'challenged';
      difundirEstado();
      return new Promise((resolve) => {
        const fin = (state, extra = {}) => { if (r.state !== 'pending') return; r.state = state; timers.clearTimeout(r.timer); if (state !== 'accepted') { yo.status = 'free'; difundirEstado(); } else { yo.status = 'playing'; difundirEstado(); } emit('challengeResult', { id, state, ...extra }); resolve({ id, state, conn, ...extra }); if (state === 'accepted') emit('duel', { id, conn: puente(conn), opponent: { id: peerId }, role: 'challenger' }); };
        conn.onMessage((raw) => {
          if (aPartida(conn, raw)) return;
          const v = validate(raw);
          if (!v.ok) { descartados++; return; }
          if (v.msg.t === 'accept' && v.msg.id === id) fin('accepted');
          else if (v.msg.t === 'decline' && v.msg.id === id) {
            if (v.msg.reason === 'crossed') return; // el otro reto gana: se resolverá con su aceptación
            fin('declined', { reason: v.msg.reason || 'no' });
          }
        });
        conn.onClose(() => fin('cancelled'));
        r.timer = timers.setTimeout(() => fin('expired'), CAD);
        enviar(conn, { t: 'challenge', id, name: yo.name, ruleVersion: RULE_VERSION });
      });
    },
    cancelChallenge(id) { const r = retos.get(id); if (r && r.state === 'pending' && r.from === yo.id) { enviar(r.conn, { t: 'cancel', id }); try { r.conn.close(); } catch { /* ya cerrada */ } } },
    /** Se llama al terminar una partida para volver a estar disponible. */
    free() { yo.status = 'free'; difundirEstado(); },
    leave() {
      if (cerrado) return;
      cerrado = true;
      timers.clearInterval(latidoTimer);
      if (hacia) { enviar(hacia, { t: 'bye' }); try { hacia.close(); } catch { /* ya cerrada */ } }
      for (const x of presentes.values()) { try { enviar(x.conn, { t: 'bye' }); x.conn && x.conn.close(); } catch { /* ya cerrada */ } }
      try { miTransporte && miTransporte.close(); } catch { /* ya cerrado */ }
      try { anclaTransporte && anclaTransporte.close(); } catch { /* ya cerrado */ }
    },
  };
  await entrar();
  return api;
}
