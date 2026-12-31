// Controlador del juego: conecta las pantallas con el motor de reglas.
// La interfaz solo cambia el estado a través de applyAction / startTurn / endTurn (FR-016).

import { clear, h } from './ui/dom.js';
import { createGame } from './rules/state.js';
import { applyAction, endTurn, validateAction } from './rules/actions.js';
import { startTurn } from './rules/turn.js';
import { chooseAction } from './ai/ai.js';
import { loadProfile, saveProfile, updateProfile, appendHistory, summarizeGame } from './ai/profile.js';
import { loadAchievements, saveAchievements, evaluateAchievements, loadProgress, saveProgress, updateProgress } from './rules/achievements.js';
import { load, save, clearAll, KEYS } from './storage.js';
import { getParams } from './rules/params.js';
import { play, setSoundEnabled } from './ui/audio.js';
import { setSpeed, getSpeed, skip, resetSkip, wait, playEffects } from './ui/animations.js';
import { menuScreen, modeScreen, gameScreen, endScreen, settingsScreen, transitionScreen } from './ui/screens.js';
import { kingSelectView } from './ui/king-select.js';
import { replayView } from './ui/replay-view.js';
import { tutorialView, TUTORIAL_START } from './ui/tutorial.js';
import { duelsView } from './ui/attack-panel.js';
import { DEFAULT_TAB } from './ui/tabs.js';
import { KING_INFO } from './rules/kings.js';
import { fmt } from './ui/format.js';
import { onlineNameScreen, lobbyScreen, challengeSentScreen, challengeReceivedScreen, waitingScreen, desyncScreen, noticeScreen } from './ui/online-screens.js';
import { cleanName } from './net/names.js';
import { AVISOS } from './net/protocol.js';

const root = document.getElementById('app');
const settings = { sound: true, animationSpeed: 'normal', aiLevel: 'adaptive', ...load(KEYS.settings, {}) };
setSoundEnabled(settings.sound !== false);
setSpeed(settings.animationSpeed || 'normal');

let game = null; // { state, log, tab, locked, reject, banner, practice, profile }
let setup = null;

function show(node) {
  clear(root).append(node);
}

function saveSettings(patch) {
  Object.assign(settings, patch);
  save(KEYS.settings, settings);
  setSoundEnabled(settings.sound !== false);
  setSpeed(settings.animationSpeed || 'normal');
}

/* ---------------- Navegación ---------------- */

function goMenu() {
  game = null;
  show(menuScreen({
    profile: loadProfile(),
    onPlay: (mode) => goMode(mode),
    onOnline: () => goOnline(), // sin argumentos: si no, el evento del clic llegaría como «error»
    onTutorial: () => goTutorial(0),
    onSettings: goSettings,
  }));
}

function goMode(mode) {
  show(modeScreen({
    mode, settings,
    onBack: goMenu,
    onStart: (opts) => {
      setup = opts;
      saveSettings({ aiLevel: opts.aiLevel || settings.aiLevel });
      show(kingSelectView({
        names: opts.names,
        isAI: opts.mode === 'hva',
        onBack: () => goMode(mode),
        onDone: (kings) => {
          // La IA elige un rey: contra su perfil si es adaptativa, al azar si no
          if (opts.mode === 'hva') kings[1] = pickAIKing(kings[0], opts.aiLevel);
          startGame({ ...opts, kings });
        },
      }));
    },
  }));
}

function pickAIKing(humanKing, level) {
  const order = ['treasurer', 'sage', 'archer', 'besieger'];
  if (level === 'adaptive') {
    const t = loadProfile();
    const w = t.winRoutes || {};
    const total = (w.invasion || 0) + (w.catapults || 0) + (w.assassin || 0);
    if (total > 0 && (w.assassin || 0) / total > 0.3) return 'sage';
    if (total > 0 && (w.catapults || 0) / total > 0.4) return 'besieger';
  }
  return order[Math.floor(Math.random() * order.length)];
}

function goTutorial(step) {
  show(tutorialView({
    step,
    onNext: () => goTutorial(step + 1),
    onPrev: () => goTutorial(step - 1),
    onExit: goMenu,
    onPractice: () => startGame({
      mode: 'hva', aiLevel: 'easy', names: ['Aprendiz', 'Rey Rival (IA)'], kings: ['treasurer', 'archer'],
      fixedStart: TUTORIAL_START, maxTurnsPerPlayer: 10, practice: true,
    }),
  }));
}

function goSettings() {
  show(settingsScreen({
    settings, unlocked: loadAchievements(), progress: loadProgress(loadProfile().games),
    onChange: (p) => { saveSettings(p); goSettings(); },
    onClear: () => {
      if (confirm('¿Borrar el perfil de la IA, el historial, los logros y los ajustes guardados?')) { clearAll(); location.reload(); }
    },
    onBack: goMenu,
  }));
}

/* ---------------- Partida ---------------- */

function startGame(opts) {
  const state = createGame(opts);
  game = {
    state, tab: DEFAULT_TAB, locked: false, reject: '', banner: '',
    practice: !!opts.practice, opts,
    log: [{ text: `Empieza la partida (semilla ${state.seed}). Empieza ${state.players[state.currentPlayer].name}.`, cls: 'sys' }],
    profile: opts.mode === 'hva' && !opts.practice ? loadProfile() : null,
  };
  beginTurn();
}

function pushLog(events, startOf = null) {
  for (const e of events) {
    const cls = { phaseChange: 'phase', randomEvent: 'event', victory: 'win', starvation: 'warn', duel: 'duel', gold: 'gold', food: 'food' }[e.kind] || '';
    game.game_dummy = 0;
    game.log.push({ text: e.text, cls });
  }
  const duels = duelsView(events);
  if (duels) game.log.push({ text: '', view: duels, cls: 'duel' });
}

function render() {
  if (!game) return;
  const { state } = game;
  if (state.phase === 'ended') return renderEnd();
  const node = gameScreen({
    state, tab: game.tab, locked: game.locked, reject: game.reject, banner: game.banner,
    log: game.log, speed: getSpeed(),
    onAction: onHumanAction,
    onTab: (t) => { game.tab = t; game.reject = ''; render(); },
    onMenu: () => { if (confirm('¿Volver al menú? Se perderá la partida en curso.')) goMenu(); },
    onSkip: skip,
    onSpeed: (v) => { saveSettings({ animationSpeed: v }); render(); },
  });
  show(node);
  const li = document.getElementById('log-list');
  if (li) li.lastElementChild?.scrollIntoView({ block: 'nearest' });
}

function beginTurn() {
  const { state } = game;
  if (state.phase === 'ended') return renderEnd();
  const { events } = startTurn(state);
  if (events.some((e) => ['phaseChange', 'randomEvent', 'starvation'].includes(e.kind))) play('alert');
  pushLog(events);
  const me = state.players[state.currentPlayer];
  game.banner = '';
  const special = events.find((e) => e.kind === 'phaseChange') || events.find((e) => e.kind === 'randomEvent') || events.find((e) => e.kind === 'starvation');
  if (special) game.banner = special.text;
  game.reject = '';
  game.tab = DEFAULT_TAB; // por defecto «Atacar»; para comprar hay que pulsar la pestaña del mercado
  game.locked = false;

  // En dos jugadores se muestra una pantalla intermedia (aunque se vea todo, evita acciones por error)
  if (state.mode === 'hvh' && state.turn > 1 && !game.transitionDone) {
    game.transitionDone = true;
    show(transitionScreen({ player: me, state, onReady: () => { render(); } }));
    return;
  }
  game.transitionDone = false;
  render();
  if (me.isAI) setTimeout(runAI, 50);
}

async function runAI() {
  if (!game) return;
  const { state } = game;
  const me = state.players[state.currentPlayer];
  if (!me.isAI || state.phase === 'ended') return;
  game.locked = true;
  await wait(getParams().ai.turnPauseMs);
  if (!game) return;
  const action = chooseAction(state, game.profile);
  await perform(action, true);
}

async function onHumanAction(action) {
  if (!game || game.locked) return;
  const v = validateAction(game.state, action);
  if (!v.ok) {
    game.reject = `⛔ ${v.reason}`;
    play('hurt');
    render();
    return;
  }
  game.locked = true;
  game.reject = '';
  await perform(action, false);
}

async function perform(action, isAI) {
  const { state } = game;
  const idx = state.currentPlayer;
  const actor = state.players[idx];
  resetSkip();
  const res = applyAction(state, action);
  if (!res.ok) {
    game.locked = false;
    game.reject = `⛔ ${res.reason}`;
    render();
    return;
  }
  pushLog(res.events);
  // Primero se pinta el estado ya resuelto y luego se anima encima
  const prevLocked = game.locked;
  game.locked = true;
  render();
  try {
    await playEffects(root, state, action, res, idx);
  } catch (e) {
    console.warn('animación', e);
  }
  game.locked = prevLocked;
  if (state.phase === 'ended') return renderEnd();
  endTurn(state);
  if (state.phase === 'ended') return renderEnd();
  beginTurn();
}

function renderEnd() {
  const { state } = game;
  if (game.finalized !== state.seed + ':' + state.log.length) {
    game.finalized = state.seed + ':' + state.log.length;
    game.newAchievements = finalizeGame();
    const w = state.result.winner;
    play(w === 0 || (w != null && !state.players[w].isAI) ? 'win' : w == null ? 'click' : 'lose');
  }
  show(endScreen({
    state, newAchievements: game.newAchievements,
    onMenu: goMenu,
    onAgain: () => startGame({ ...game.opts, seed: null }),
    onReplay: () => show(replayView({ state, onClose: renderEnd })),
  }));
}

/** Guarda perfil, historial y logros al terminar. Devuelve los logros nuevos. */
function finalizeGame() {
  const { state } = game;
  const result = { ...state.result, seed: state.seed };
  let earned = [];
  if (!game.practice) {
    appendHistory({ ...summarizeGame(result, 0), mode: state.mode, level: state.aiLevel, kings: state.players.map((p) => p.king), seed: state.seed });
    if (state.mode === 'hva') {
      const prevProfile = loadProfile();
      const prof = updateProfile(prevProfile, result, 0);
      saveProfile(prof);
      const progress = updateProgress(loadProgress(prevProfile.games), result, 0, state.players[0].king);
      saveProgress(progress);
      const have = loadAchievements();
      earned = evaluateAchievements(result, progress, 0, have);
      // «Coleccionista» puede completarse con otro logro de la misma partida: se vuelve a evaluar
      const second = evaluateAchievements(result, progress, 0, [...have, ...earned]);
      earned = [...earned, ...second];
      if (earned.length) saveAchievements([...have, ...earned]);
    }
  }
  return earned;
}

// Información útil para depurar desde la consola del navegador.
window.__juego = { get game() { return game; }, getParams, KING_INFO, fmt };

goMenu();


/* =====================================================================================================
   Partidas en línea (spec 003). Todo lo de red se importa SOLO al entrar en «Jugar en línea», de modo que
   los otros modos no dependen de la red ni del CDN (FR-017).
   ===================================================================================================== */

let online = null; // { lobby, session, name, transportFactory, ... }

function leerNombreOnline() { return load(KEYS.online, { name: '' }).name || ''; }

async function goOnline(error = '') {
  if (typeof error !== 'string') error = ''; // defensa: nunca pintar un objeto como si fuera un mensaje
  salirDeLinea();
  show(onlineNameScreen({
    lastName: leerNombreOnline(), error,
    onBack: goMenu,
    onEnter: (raw) => entrarEnSala(raw),
  }));
}

function salirDeLinea() {
  if (online) {
    try { online.session && online.session.close(); } catch { /* ya cerrada */ }
    try { online.lobby && online.lobby.leave(); } catch { /* ya cerrada */ }
  }
  online = null;
}

async function entrarEnSala(raw) {
  const c = cleanName(raw);
  if (!c.ok) return goOnline(c.error);
  show(onlineNameScreen({ lastName: raw, busy: true, onBack: goMenu, onEnter: () => {} }));
  try {
    const { joinLobby } = await import('./net/lobby.js');
    // Modo de desarrollo SIN RED: con ?red=local las dos pestañas del mismo navegador se conectan por BroadcastChannel,
    // sin tocar ningún servicio externo. Sin ese parámetro se usa PeerJS (red real).
    const local = new URLSearchParams(location.search).get('red') === 'local';
    const crearTransporte = local ? (await import('./net/local-channel.js')).createChannelTransport : (await import('./net/transport.js')).createTransport;

    save(KEYS.online, { name: c.name });
    const lobby = await joinLobby({ name: c.name, crear: (id) => crearTransporte({ id }) });
    online = { lobby, name: c.name, session: null, status: 'free', banner: '', error: '' };
    cablearSala();
    pintarSala();
  } catch (e) {
    salirDeLinea();
    console.warn('No se pudo entrar en la sala', e);
    const motivo = { carga: 'No se pudo descargar la librería de conexión (¿bloqueador de anuncios, red de empresa o sin internet?).', servidor: 'No se pudo contactar con el servicio público de conexión (puede estar bloqueado en tu red o tardar demasiado).', sala: 'No se pudo conectar con la sala (tu red o cortafuegos pueden impedir conexiones directas).' };
    const detalle = e && e.etapa ? ' ' + (motivo[e.etapa] || '') + ' [' + e.etapa + ': ' + (e.original || e.type) + ']' : '';
    const texto = e && e.type === 'bad-name' ? e.message : (AVISOS['service-down'] + ' ' + (e && e.type === 'browser-incompatible' ? 'Tu navegador no admite conexiones directas.' : '') + detalle);
    show(noticeScreen({ title: 'No se pudo entrar en la sala', text: texto.trim(), onBack: goMenu, label: 'Volver al menú' }));
  }
}

function pintarSala() {
  if (!online || online.session) return;
  const { lobby } = online;
  show(lobbyScreen({
    players: lobby.players(), myId: lobby.id, status: online.status, banner: online.banner, error: online.error,
    onChallenge: (p) => retar(p),
    onLeave: () => { salirDeLinea(); goMenu(); },
  }));
}

function cablearSala() {
  const { lobby } = online;
  lobby.on('roster', () => { if (online && !online.session && !online.pantallaFija) pintarSala(); });
  lobby.on('lost', () => { if (online) { online.banner = 'Se perdió la conexión con la sala. Reintentando…'; pintarSala(); } });
  lobby.on('error', (m) => { if (online) { online.error = AVISOS[m] || 'Ha ocurrido un error de conexión.'; pintarSala(); } });
  lobby.on('challenge', (c) => recibirReto(c));
  lobby.on('duel', (d) => empezarDuelo(d));
}

function cuentaAtras(segundos, pintar) {
  let t = segundos;
  const id = setInterval(() => { t--; if (t <= 0) { clearInterval(id); return; } pintar(t); }, 1000);
  return { stop: () => clearInterval(id), valor: () => t };
}

async function retar(p) {
  if (!online) return;
  online.pantallaFija = true;
  const nombre = p.displayName || p.name;
  const secs = (getParams().online || {}).challengeSeconds ?? 60;
  const pintar = (t) => show(challengeSentScreen({ opponentName: nombre, seconds: t, onCancel: () => online && online.lobby.cancelChallenge(online.retoId) }));
  pintar(secs);
  const cuenta = cuentaAtras(secs, pintar);
  try {
    const res = await online.lobby.challenge(p.id);
    cuenta.stop();
    if (res.state !== 'accepted') {
      online.pantallaFija = false;
      online.error = { declined: `${nombre} ha rechazado el reto.`, expired: `${nombre} no ha respondido a tiempo.`, cancelled: 'El reto se canceló.' }[res.state] || '';
      pintarSala();
    }
  } catch (e) {
    cuenta.stop();
    online.pantallaFija = false;
    online.error = e && e.message ? e.message : 'No se pudo enviar el reto.';
    pintarSala();
  }
}

function recibirReto(c) {
  if (!online) return;
  online.pantallaFija = true;
  const secs = (getParams().online || {}).challengeSeconds ?? 60;
  const pintar = (t) => show(challengeReceivedScreen({ opponentName: c.name, seconds: t, onAccept: () => { cuenta.stop(); c.accept(); }, onDecline: () => { cuenta.stop(); online.pantallaFija = false; c.decline(); pintarSala(); } }));
  const cuenta = cuentaAtras(secs, pintar);
  pintar(secs);
  online.lobby.on('challengeResult', function once(r) { if (r.id === c.id && r.state !== 'accepted') { cuenta.stop(); if (online) { online.pantallaFija = false; pintarSala(); } } });
}

async function empezarDuelo(d) {
  if (!online || online.session) return;
  online.pantallaFija = true;
  const { createSession } = await import('./net/session.js');
  const nombreRival = (online.lobby.players().find((p) => p.id === d.opponent.id) || {}).name || 'Rival';
  // Elección de rey: se compromete a la vez que la semilla y se revela cuando ambos han elegido
  show(kingSelectView({
    names: [online.name, nombreRival], isAI: true, onBack: () => { salirDeLinea(); goMenu(); },
    onDone: (reyes) => {
      const session = createSession({ conn: d.conn, role: d.role, names: { local: online.name, remote: nombreRival }, king: reyes[0], sessionId: d.id });
      online.session = session;
      show(waitingScreen({ title: 'Preparando la partida…', detail: 'Se acuerda la semilla con tu rival para que ninguno controle el azar.', onCancel: () => { salirDeLinea(); goMenu(); } }));
      enlazarSesion(session, nombreRival);
      session.start();
    },
  }));
}

function enlazarSesion(session, nombreRival) {
  session.on('started', ({ state, local, startEvents }) => {
    game = {
      state, tab: DEFAULT_TAB, locked: false, reject: '', banner: '', practice: false, online: true, session, local,
      opts: { mode: 'online' },
      log: [{ text: `Empieza la partida en línea contra ${nombreRival} (semilla ${state.seed}). Empieza ${state.players[state.currentPlayer].name}.`, cls: 'sys' }],
      profile: null,
    };
    renderOnline();
  });
  session.on('turn', ({ startEvents }) => { if (game && game.online) { if (startEvents && startEvents.length) pushLog(startEvents); game.tab = DEFAULT_TAB; game.reject = ''; renderOnline(); } });
  session.on('remote-action', async ({ action, result }) => {
    if (!game || !game.online) return;
    pushLog(result.events);
    game.locked = true; renderOnline();
    try { await playEffects(root, game.state, action, result, game.state.currentPlayer === game.local ? 1 - game.local : game.local); } catch { /* sin animación */ }
    game.locked = false; renderOnline();
  });
  session.on('local-action', ({ result }) => { if (game) { pushLog(result.events); renderOnline(); } });
  session.on('state', () => { if (game && game.online) renderOnline(); });
  session.on('peer-gone', ({ graceMs }) => { if (!game) return; game.graceUntil = Date.now() + graceMs; renderOnline(); game.timer = setInterval(() => { if (!game || !game.online) return; renderOnline(); }, 1000); play('alert'); });
  session.on('peer-back', () => { if (game) { clearInterval(game.timer); game.graceUntil = 0; renderOnline(); } });
  session.on('ended', () => { if (game) { clearInterval(game.timer); renderEndOnline(); } });
  session.on('desync', () => { clearInterval(game && game.timer); show(desyncScreen({ onBack: () => volverASala() })); });
  session.on('error', (e) => { if (e === 'bad-reveal' || e === 'bad-version') show(noticeScreen({ title: 'No se pudo empezar', text: AVISOS[e], onBack: () => volverASala(), label: 'Volver a la sala' })); });
  session.on('closed', ({ reason }) => { if (reason === 'conexión cerrada' && online && online.session === session && (!game || !game.state || game.state.phase !== 'ended')) show(noticeScreen({ title: 'Conexión perdida', text: 'La conexión con tu rival se cerró antes de empezar.', onBack: () => volverASala(), label: 'Volver a la sala' })); });
  session.on('rematch', () => { volverASala(); });
}

function renderOnline() {
  if (!game || !game.online) return;
  const { state, session } = game;
  if (state.phase === 'ended') return renderEndOnline();
  const miTurno = session.myTurn;
  const rival = state.players[1 - game.local];
  const restante = game.graceUntil ? Math.max(0, Math.ceil((game.graceUntil - Date.now()) / 1000)) : 0;
  const aviso = session.phase === 'paused' ? `⚠️ ${rival.name} se ha desconectado. Se le espera ${restante} s; si no vuelve, ganas por abandono.` : (session.pending ? 'Esperando a que tu rival confirme tu acción…' : '');
  const node = gameScreen({
    state, tab: game.tab, locked: game.locked || !miTurno || session.phase !== 'playing', reject: game.reject, banner: aviso || game.banner,
    log: game.log, speed: getSpeed(), onlineLocal: game.local,
    onAction: onOnlineAction,
    onTab: (t) => { game.tab = t; game.reject = ''; renderOnline(); },
    onMenu: () => { if (confirm('¿Abandonar la partida? Tu rival ganará por abandono.')) { session.resign(); } },
    onSkip: skip,
    onSpeed: (v) => { saveSettings({ animationSpeed: v }); renderOnline(); },
  });
  show(node);
  const li = document.getElementById('log-list');
  if (li) li.lastElementChild?.scrollIntoView({ block: 'nearest' });
}

async function onOnlineAction(action) {
  if (!game || !game.online || game.locked) return;
  const res = game.session.sendAction(action);
  if (!res.ok) { game.reject = `⛔ ${res.reason}`; play('hurt'); renderOnline(); return; }
  game.reject = '';
  game.locked = true; renderOnline();
  try { await playEffects(root, game.state, action, res.result, game.local); } catch { /* sin animación */ }
  game.locked = false; renderOnline();
}

function renderEndOnline() {
  const { state, session } = game;
  if (!game.finalizado) { game.finalizado = true; play(state.result.winner === game.local ? 'win' : state.result.winner == null ? 'click' : 'lose'); if (online && online.lobby) online.lobby.free(); }
  show(endScreen({
    state, newAchievements: [],
    onMenu: () => { salirDeLinea(); goMenu(); },
    onAgain: () => session.rematch(),
    onReplay: () => show(replayView({ state, onClose: renderEndOnline, eager: true })),
    again: { label: '🔁 Proponer revancha' },
    exit: { label: '🚪 Volver a la sala', fn: () => volverASala() },
  }));
}

// Al cerrar la pestaña en mitad de una partida en línea, el navegador pide confirmación. No se envía «abandono» al
// cerrar: no es fiable. Si la persona cierra igualmente, el rival lo detecta como desconexión y espera 90 s (FR-012).
window.addEventListener('beforeunload', (e) => {
  if (game && game.online && game.session && game.state && game.state.phase !== 'ended') { e.preventDefault(); e.returnValue = ''; }
});

function volverASala() {
  const lobby = online && online.lobby;
  if (online && online.session) { try { online.session.close(); } catch { /* ya cerrada */ } online.session = null; }
  if (game && game.timer) clearInterval(game.timer);
  game = null;
  if (!online || !lobby) return goOnline();
  online.pantallaFija = false; online.status = 'free'; online.banner = ''; online.error = '';
  lobby.free();
  pintarSala();
}
