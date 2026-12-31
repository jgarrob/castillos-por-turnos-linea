// Transporte de DESARROLLO entre pestañas del mismo navegador mediante BroadcastChannel (spec 003).
// No usa red ni ningún servicio externo: sirve para probar la interfaz con dos pestañas sin conectar con nadie.
// Misma interfaz que transport.js y loopback.js. Solo se activa con ?red=local en la dirección.
//
// Cada «par» escucha un canal propio llamado `jct:<id>`; un mensaje lleva { de, a, k, ... }.

const NOMBRE = 'jct-local-v1';
let contador = 0;

function azar() { return Math.random().toString(36).slice(2, 8); }

export function createChannelTransport({ id = null } = {}) {
  const miId = id || `local-${azar()}-${++contador}`;
  const canal = new BroadcastChannel(NOMBRE);
  let abierto = false;
  let onConn = () => {};
  const conexiones = new Map(); // idConexion -> conn
  const ocupados = new Set();   // ids que sé que están en uso (por respuestas a «quién»)

  function fabricar(peer, cid) {
    const c = {
      peer, open: true, _msg: [], _close: [], _espera: [],
      send(obj) { if (!c.open) throw new Error('conexión cerrada'); canal.postMessage({ k: 'datos', cid, de: miId, a: peer, obj: JSON.parse(JSON.stringify(obj)) }); },
      onMessage(f) { c._msg.push(f); if (c._espera.length) { const q = c._espera.splice(0); q.forEach((m) => f(m)); } },
      onClose(f) { c._close.push(f); },
      close() {
        if (!c.open) return;
        c.open = false;
        try { canal.postMessage({ k: 'cerrar', cid, de: miId, a: peer }); } catch { /* canal cerrado */ }
        c._close.forEach((f) => f());
        conexiones.delete(cid);
      },
    };
    return c;
  }

  canal.onmessage = (ev) => {
    const m = ev.data;
    if (!m || m.a !== miId) return;
    // Antes de abrir solo se atiende la respuesta a mi pregunta «quién» (si no, nunca sabría que el id está ocupado)
    if (!abierto && m.k !== 'yo') return;
    if (m.k === 'conectar') {
      const c = fabricar(m.de, m.cid);
      conexiones.set(m.cid, c);
      canal.postMessage({ k: 'aceptada', cid: m.cid, de: miId, a: m.de });
      queueMicrotask(() => onConn(c));
    } else if (m.k === 'aceptada') {
      const e = pendientes.get(m.cid);
      if (e) { pendientes.delete(m.cid); clearTimeout(e.t); e.ok(); }
    } else if (m.k === 'datos') {
      const c = conexiones.get(m.cid);
      if (!c || !c.open) return;
      if (c._msg.length) c._msg.forEach((f) => f(m.obj)); else c._espera.push(m.obj);
    } else if (m.k === 'cerrar') {
      const c = conexiones.get(m.cid);
      if (c && c.open) { c.open = false; c._close.forEach((f) => f()); conexiones.delete(m.cid); }
    } else if (m.k === 'quien') {
      if (abierto) canal.postMessage({ k: 'yo', de: miId, a: m.de });
    } else if (m.k === 'yo') {
      const e = consultas.get(m.de);
      if (e) { clearTimeout(e.t); consultas.delete(m.de); e.ocupado(); }
    }
  };
  const pendientes = new Map();
  const consultas = new Map();

  const t = {
    id: miId,
    get isOpen() { return abierto; },
    async open() {
      // ¿Hay alguien con ese id? Se pregunta y se espera una respuesta breve
      if (id) {
        const ocupado = await new Promise((res) => {
          const e = { ocupado: () => res(true), t: setTimeout(() => { consultas.delete(id); res(false); }, 250) };
          consultas.set(id, e);
          canal.postMessage({ k: 'quien', de: miId, a: id });
        });
        if (ocupado) throw Object.assign(new Error('id ocupado'), { type: 'unavailable-id' });
      }
      abierto = true;
      return miId;
    },
    connect(destino) {
      return new Promise((resolve, reject) => {
        if (!abierto) return reject(Object.assign(new Error('no abierto'), { type: 'network' }));
        const cid = `${miId}>${destino}#${azar()}`;
        const c = fabricar(destino, cid);
        conexiones.set(cid, c);
        const espera = setTimeout(() => { pendientes.delete(cid); conexiones.delete(cid); reject(Object.assign(new Error('no disponible'), { type: 'peer-unavailable' })); }, 1500);
        pendientes.set(cid, { t: espera, ok: () => resolve(c) });
        canal.postMessage({ k: 'conectar', cid, de: miId, a: destino });
      });
    },
    onConnection(f) { onConn = f; },
    close() {
      abierto = false;
      for (const c of [...conexiones.values()]) c.close();
      try { canal.close(); } catch { /* ya cerrado */ }
    },
    cut() { abierto = false; try { canal.close(); } catch { /* ya cerrado */ } },
  };
  return t;
}
