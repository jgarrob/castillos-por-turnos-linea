// Transporte real sobre PeerJS (spec 003, research §2). Misma interfaz que loopback.js.
// La librería solo se carga al llamar a createTransport().open(): los modos que no usan la red no
// dependen del CDN (FR-017). La integridad (SRI) impide que un CDN comprometido sirva otro código.

export const PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';
export const PEERJS_SRI = 'sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';

// Traducción de los errores de PeerJS a los códigos del contrato (protocol.md)
const ERRORES = {
  'unavailable-id': 'unavailable-id',
  'peer-unavailable': 'peer-unavailable',
  network: 'service-down',
  'server-error': 'service-down',
  'socket-error': 'service-down',
  'socket-closed': 'service-down',
  'browser-incompatible': 'browser-incompatible',
  'webrtc': 'service-down',
};

// etapa: 'carga' (descargar PeerJS), 'servidor' (registrarse en el servicio público) o 'sala' (conectar con la sala)
export function mapError(e, etapa = '') {
  const tipo = (e && (e.type || e.message)) || 'unknown';
  return Object.assign(new Error(String(tipo)), { type: ERRORES[tipo] || 'service-down', original: tipo, etapa });
}

let cargando = null;

/** Carga PeerJS una sola vez. `doc` y `ventana` permiten sustituirlos en las pruebas. */
export function loadPeerJS({ doc = globalThis.document, ventana = globalThis.window, timeout = 10000 } = {}) {
  if (ventana && ventana.Peer) return Promise.resolve(ventana.Peer);
  if (cargando) return cargando;
  cargando = new Promise((resolve, reject) => {
    if (!doc) return reject(mapError({ type: 'browser-incompatible' }, 'carga'));
    const s = doc.createElement('script');
    s.src = PEERJS_URL;
    s.integrity = PEERJS_SRI;
    s.crossOrigin = 'anonymous';
    const t = setTimeout(() => { cargando = null; reject(mapError({ type: 'network' }, 'carga')); }, timeout);
    s.onload = () => { clearTimeout(t); ventana.Peer ? resolve(ventana.Peer) : (cargando = null, reject(mapError({ type: 'browser-incompatible' }, 'carga'))); };
    s.onerror = () => { clearTimeout(t); cargando = null; reject(mapError({ type: 'network' }, 'carga')); };
    doc.head.append(s);
  });
  return cargando;
}

/** Envuelve una DataConnection de PeerJS con la interfaz común (send, onMessage, onClose, close, open). */
export function wrapConn(dc) {
  // PeerJS descarta los datos que llegan sin manejador: se guardan hasta que alguien escuche
  const manejadores = [];
  const espera = [];
  dc.on('data', (m) => { if (manejadores.length) manejadores.forEach((f) => f(m)); else espera.push(m); });
  const c = {
    peer: dc.peer,
    get open() { return !!dc.open; },
    send(obj) { dc.send(obj); },
    onMessage(f) { manejadores.push(f); if (espera.length) { const q = espera.splice(0); q.forEach((m) => f(m)); } },
    onClose(f) { dc.on('close', f); dc.on('error', f); },
    close() { try { dc.close(); } catch { /* ya cerrada */ } },
  };
  return c;
}

/**
 * Crea un transporte real. `PeerClass` permite inyectar un doble en las pruebas.
 * id (opcional): identificador fijo, por ejemplo el de la sala.
 */
export function createTransport({ id = null, PeerClass = null, opts = {} } = {}) {
  let peer = null;
  let onConn = () => {};
  const t = {
    id: id,
    get isOpen() { return !!(peer && !peer.destroyed && peer.open); },
    async open() {
      const P = PeerClass || (await loadPeerJS());
      return new Promise((resolve, reject) => {
        peer = id ? new P(id, { debug: 0, ...opts }) : new P({ debug: 0, ...opts });
        const espera = setTimeout(() => reject(mapError({ type: 'network' }, 'servidor')), 10000);
        peer.on('open', (real) => { clearTimeout(espera); t.id = real; resolve(real); });
        peer.on('error', (e) => { clearTimeout(espera); reject(mapError(e, 'servidor')); });
        peer.on('connection', (dc) => dc.on('open', () => onConn(wrapConn(dc))));
      });
    },
    connect(destino) {
      return new Promise((resolve, reject) => {
        if (!peer) return reject(mapError({ type: 'network' }, 'sala'));
        const dc = peer.connect(destino, { reliable: true, serialization: 'json' });
        const espera = setTimeout(() => reject(mapError({ type: 'peer-unavailable' }, 'sala')), 10000);
        dc.on('open', () => { clearTimeout(espera); resolve(wrapConn(dc)); });
        dc.on('error', (e) => { clearTimeout(espera); reject(mapError(e, 'sala')); });
        peer.on('error', (e) => { if (e && e.type === 'peer-unavailable') { clearTimeout(espera); reject(mapError(e, 'sala')); } });
      });
    },
    onConnection(f) { onConn = f; },
    close() { try { if (peer) peer.destroy(); } catch { /* ya destruido */ } },
    cut() { t.close(); },
  };
  return t;
}
