// Pantallas del juego en línea (spec 003). Solo pintan: la lógica vive en src/net/ y en src/main.js.
// Todo texto de otra persona se pone con textContent (la función h() lo hace): nunca como HTML (FR-019).

import { h } from './dom.js';
import { NAME_MAX } from '../net/names.js';

const RIESGOS = [
  'Esta partida es entre dos personas por internet y sin servidor propio.',
  'Sirve para jugar con amigos de confianza: alguien con el juego modificado podría abandonar cuando va perdiendo o calcular el azar por adelantado. Los trucos sobre tus recursos sí se detectan y paran la partida.',
  'El nombre que elijas es libre y no se verifica: otra persona puede usar el mismo.',
  'Tu rival y el servicio de conexión pueden ver tu dirección de red (es propio de las conexiones directas).',
];

export function onlineNameScreen({ lastName = '', onBack, onEnter, error = '', busy = false }) {
  const input = h('input', { type: 'text', class: 'name', value: lastName, maxlength: NAME_MAX + 4, 'aria-label': 'Tu nombre', placeholder: 'Tu nombre' });
  const fallo = h('div', { class: 'reject', role: 'alert' }, error);
  const entrar = () => onEnter(input.value);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel setup' },
      h('h2', {}, '🌐 Jugar en línea'),
      h('p', { class: 'hint' }, 'Juega contra otra persona desde otro equipo. No hace falta cuenta ni contraseña: solo un nombre.'),
      h('label', {}, `Tu nombre (hasta ${NAME_MAX} caracteres)`, input),
      fallo,
      h('details', { open: true }, h('summary', {}, 'Antes de jugar, ten en cuenta'), h('ul', { class: 'risks' }, RIESGOS.map((t) => h('li', {}, t)))),
      h('div', { class: 'row-buttons' },
        h('button', { class: 'btn', onclick: onBack }, '← Atrás'),
        h('button', { class: 'btn primary', disabled: busy, onclick: entrar }, busy ? 'Conectando…' : 'Entrar en la sala'))));
}

const ESTADO = { free: '🟢 disponible', playing: '🎮 en partida', challenged: '⏳ con un reto' };

export function lobbyScreen({ players, myId, status, banner, error, onChallenge, onLeave }) {
  const otros = players.filter((p) => p.id !== myId);
  const lista = otros.length
    ? h('ul', { class: 'lobby-list' }, otros.map((p) => h('li', { class: 'lobby-row' },
      h('span', { class: 'lobby-name' }, p.displayName || p.name),
      h('small', {}, ESTADO[p.status] || p.status),
      h('button', { class: 'btn', disabled: p.status !== 'free' || status !== 'free', title: p.status !== 'free' ? 'Ahora no está disponible' : '', onclick: () => onChallenge(p) }, 'Retar'))))
    : h('p', { class: 'hint' }, 'Aún no hay nadie más en la sala. Comparte el enlace de este juego con un amigo para que entre.');
  const yo = players.find((p) => p.id === myId);
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel setup' },
      h('h2', {}, '🌐 Sala'),
      h('p', { class: 'hint' }, `Eres «${yo ? (yo.displayName || yo.name) : '…'}». ${otros.length} persona(s) más en la sala.`),
      banner ? h('div', { class: 'banner' }, banner) : null,
      error ? h('div', { class: 'reject', role: 'alert' }, error) : null,
      lista,
      h('div', { class: 'row-buttons' }, h('button', { class: 'btn', onclick: onLeave }, '← Salir de la sala'))));
}

export function challengeSentScreen({ opponentName, seconds, onCancel }) {
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel transition' },
      h('h2', {}, `Esperando a ${opponentName}…`),
      h('p', {}, `Le has enviado un reto. Caduca en ${seconds} segundos si no responde.`),
      h('button', { class: 'btn', onclick: onCancel }, 'Cancelar el reto')));
}

export function challengeReceivedScreen({ opponentName, seconds, onAccept, onDecline }) {
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel transition' },
      h('h1', {}, '⚔️ ¡Te retan!'),
      h('p', {}, h('strong', {}, opponentName), ' quiere jugar contra ti.'),
      h('p', { class: 'hint' }, `Caduca en ${seconds} segundos.`),
      h('div', { class: 'row-buttons' },
        h('button', { class: 'btn primary big', onclick: onAccept }, 'Aceptar'),
        h('button', { class: 'btn', onclick: onDecline }, 'Rechazar'))));
}

export function waitingScreen({ title, detail, onCancel }) {
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel transition' },
      h('h2', {}, title), detail ? h('p', {}, detail) : null,
      onCancel ? h('button', { class: 'btn', onclick: onCancel }, 'Cancelar') : null));
}

export function desyncScreen({ onBack }) {
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel end-panel lose' },
      h('div', { class: 'end-icon' }, '⚠️'),
      h('h1', {}, 'La partida se ha detenido'),
      h('p', {}, 'Los dos juegos no coinciden, así que no hay ganador. Puede deberse a que una de las dos personas usa otra versión del juego o ha modificado algo.'),
      h('div', { class: 'row-buttons' }, h('button', { class: 'btn primary', onclick: onBack }, 'Volver a la sala'))));
}

export function noticeScreen({ title, text, onBack, label = 'Volver al menú' }) {
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel transition' }, h('h2', {}, title), h('p', {}, text), h('button', { class: 'btn primary', onclick: onBack }, label)));
}

/** Banner de conexión que se pone encima de la pantalla de partida. */
export function connectionBanner({ phase, secondsLeft, rivalName }) {
  if (phase === 'paused') return h('div', { class: 'banner banner-warn', role: 'status' }, `⚠️ ${rivalName} se ha desconectado. Se le espera ${secondsLeft} s; si no vuelve, ganas por abandono.`);
  return null;
}
