// Transporte en memoria (spec 003). Misma interfaz que transport.js, sin red: sirve para las pruebas
// automáticas y para desarrollar sin conectar con ningún servicio.
//
// Interfaz común de un transporte:
//   t.id                      identificador propio
//   t.open() → Promise<id>    se hace visible en la red
//   t.connect(id) → Promise<Conn>
//   t.onConnection(fn)        fn(Conn) cuando alguien se conecta a mí
//   t.close()
// Conn: { peer, send(obj), onMessage(fn), onClose(fn), close(), open }

let contador = 0;

/** Una «red» compartida entre transportes simulados, con retraso, pérdida y reordenación configurables. */
export function createNetwork(opts = {}) {
  const net = {
    opts: { delay: 0, jitter: 0, drop: 0, reorder: false, seed: 1, ...opts },
    peers: new Map(),
    pendientes: [],
    sent: 0,
    dropped: 0,
    _s: (opts.seed || 1) >>> 0,
  };
  net.rand = () => {
    net._s = (net._s + 0x6d2b79f5) >>> 0;
    let t = net._s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return net;
}

export function createLoopback(net, id = null) {
  const miId = id || `peer-${++contador}`;
  let abierto = false;
  const conexiones = new Set();
  let onConn = () => {};

  function crearConn(peer) {
    const c = {
      peer, open: true, remoto: null, _msg: [], _close: [],
      _espera: [],
      send(obj) {
        if (!c.open) throw new Error('conexión cerrada');
        net.sent++;
        const o = net.opts;
        if (o.drop && net.rand() < o.drop) { net.dropped++; return; }
        const texto = JSON.stringify(obj);
        const entrega = () => {
          const r = c.remoto;
          if (!r || !r.open) return;
          const m = JSON.parse(texto);
          // sin manejador todavía: se guarda y se entrega al registrarlo (no se pierde nada por llegar antes)
          if (r._msg.length === 0) r._espera.push(m); else for (const f of r._msg) f(m);
        };
        const espera = o.delay + (o.jitter ? Math.floor(net.rand() * o.jitter) : 0);
        if (o.reorder) {
          // se acumula y se entrega al vaciar la red, en un orden barajado de forma reproducible
          net.pendientes.push(entrega);
        } else if (espera > 0) {
          setTimeout(entrega, espera);
        } else {
          entrega();
        }
      },
      onMessage(f) { c._msg.push(f); if (c._espera.length) { const q = c._espera.splice(0); for (const m of q) f(m); } },
      onClose(f) { c._close.push(f); },
      close() {
        if (!c.open) return;
        c.open = false;
        for (const f of c._close) f();
        const r = c.remoto;
        if (r && r.open) { r.open = false; for (const f of r._close) f(); }
        conexiones.delete(c);
      },
    };
    return c;
  }

  const t = {
    id: miId,
    get isOpen() { return abierto; },
    open() {
      const previo = net.peers.get(miId);
      if (previo && previo.abierto) return Promise.reject(Object.assign(new Error('id ocupado'), { type: 'unavailable-id' }));
      abierto = true;
      net.peers.set(miId, { t, abierto: true, onConn: (c) => onConn(c) });
      return Promise.resolve(miId);
    },
    connect(destino) {
      if (!abierto) return Promise.reject(Object.assign(new Error('no abierto'), { type: 'network' }));
      const d = net.peers.get(destino);
      if (!d || !d.abierto) return Promise.reject(Object.assign(new Error('no disponible'), { type: 'peer-unavailable' }));
      const a = crearConn(destino);
      const b = crearConn(miId);
      a.remoto = b; b.remoto = a;
      conexiones.add(a);
      queueMicrotask(() => d.onConn(b));
      return Promise.resolve(a);
    },
    onConnection(f) { onConn = f; },
    close() {
      abierto = false;
      const e = net.peers.get(miId);
      if (e) e.abierto = false;
      for (const c of [...conexiones]) c.close();
    },
    /** Corte de red sin cierre limpio: el otro lo detecta solo por falta de latido. */
    cut() {
      for (const c of conexiones) { c.open = false; if (c.remoto) c.remoto.open = false; }
      abierto = false;
      const e = net.peers.get(miId);
      if (e) e.abierto = false;
    },
  };
  return t;
}

/** Entrega los mensajes acumulados con `reorder`, barajados de forma reproducible. */
export function flush(net) {
  const lista = net.pendientes.splice(0);
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(net.rand() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  for (const f of lista) f();
  return lista.length;
}
