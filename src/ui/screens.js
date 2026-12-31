// Pantallas: menú, modo, partida, fin de partida y ajustes.

import { h } from './dom.js';
import { fmt } from './format.js';
import { playerPanel, turnBar } from './render.js';
import { marketPanel } from './market-panel.js';
import { attackPanel, duelsView } from './attack-panel.js';
import { REASON_TEXT } from '../rules/scoring.js';
import { totalCasualties } from '../rules/stats.js';
import { ACHIEVEMENTS } from '../rules/achievements.js';
import { castleSVG } from '../../assets/art.js';
import { TABS } from './tabs.js';

export function menuScreen({ onPlay, onOnline, onTutorial, onSettings, profile }) {
  return h('div', { class: 'screen center menu' },
    h('div', { class: 'title-art', html: castleSVG(1, '#f2c14e') }),
    h('h1', { class: 'game-title' }, 'Castillos por Turnos'),
    h('p', { class: 'tagline' }, 'Compra, recluta y ataca. Destruye el castillo, invade o asesina al rey.'),
    h('div', { class: 'menu-buttons' },
      h('button', { class: 'btn primary big', onclick: () => onPlay('hva') }, '⚔️ Jugar contra la IA'),
      h('button', { class: 'btn big', onclick: () => onPlay('hvh') }, '👥 Dos jugadores (mismo equipo)'),
      onOnline ? h('button', { class: 'btn big', onclick: onOnline }, '🌐 Jugar en línea') : null,
      h('button', { class: 'btn big', onclick: onTutorial }, '📖 Tutorial: cómo se juega'),
      h('button', { class: 'btn big', onclick: onSettings }, '⚙️ Ajustes y logros')),
    profile && profile.games ? h('p', { class: 'hint' }, `Has jugado ${profile.games} partida(s) contra la IA: la IA adaptativa aprende de ellas.`) : null);
}

export function modeScreen({ mode, onStart, onBack, settings }) {
  const nameA = h('input', { type: 'text', value: 'Jugador 1', maxlength: 16, class: 'name' });
  const nameB = h('input', { type: 'text', value: 'Jugador 2', maxlength: 16, class: 'name' });
  const level = h('select', { class: 'name' },
    h('option', { value: 'easy' }, 'Fácil'),
    h('option', { value: 'normal' }, 'Normal'),
    h('option', { value: 'adaptive' }, 'Adaptativa: aprende de tus partidas'));
  level.value = settings.aiLevel || 'adaptive';
  const seed = h('input', { type: 'text', placeholder: 'al azar', class: 'name', 'aria-label': 'Semilla (opcional)' });
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel setup' },
      h('h2', {}, mode === 'hva' ? 'Partida contra la IA' : 'Partida de dos jugadores'),
      h('label', {}, 'Tu nombre', nameA),
      mode === 'hvh' ? h('label', {}, 'Nombre del jugador 2', nameB) : h('label', {}, 'Nivel de la IA', level),
      mode === 'hva' ? h('p', { class: 'hint' }, 'La IA adaptativa estudia cómo juegas (qué ataques usas y cuándo) y prepara contramedidas en las siguientes partidas.') : null,
      h('details', {}, h('summary', {}, 'Opciones avanzadas'), h('label', {}, 'Semilla (repite la misma partida)', seed)),
      h('div', { class: 'row-buttons' },
        h('button', { class: 'btn', onclick: onBack }, '← Atrás'),
        h('button', { class: 'btn primary', onclick: () => onStart({
          mode,
          names: mode === 'hva' ? [nameA.value.trim() || 'Jugador 1', 'Rey Rival (IA)'] : [nameA.value.trim() || 'Jugador 1', nameB.value.trim() || 'Jugador 2'],
          aiLevel: mode === 'hva' ? level.value : null,
          seed: /^\d+$/.test(seed.value.trim()) ? Number(seed.value.trim()) : null,
        }) }, 'Elegir rey →'))));
}

export function transitionScreen({ player, state, onReady }) {
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel transition' },
      h('h1', {}, `Turno de ${player.name}`),
      h('p', {}, 'Pasa el equipo al siguiente jugador. Cuando estés listo, continúa.'),
      h('button', { class: 'btn primary big', onclick: onReady }, `Soy ${player.name}: continuar`)));
}

/**
 * Pantalla de partida. `ctx` aporta: state, tab, locked, log, onAction, onTab, onMenu, onSkip,
 * speed, onSpeed, banner.
 */
export function gameScreen(ctx) {
  const { state, tab, locked } = ctx;
  const idx = state.currentPlayer;
  const me = state.players[idx];
  const humanTurn = !me.isAI && state.phase !== 'ended';
  const canAct = humanTurn && !locked;

  const tabs = TABS.map((t) => [t.id, t.label]);

  let body;
  if (!humanTurn) {
    body = h('div', { class: 'action-tab waiting' }, h('p', {}, me.isAI ? `🤔 ${me.name} está pensando…` : 'Esperando…'));
  } else if (tab === 'attack') body = attackPanel(state, ctx.onAction, !canAct);
  else if (tab === 'pass') body = h('div', { class: 'action-tab' }, h('p', { class: 'hint' }, 'Pasar el turno no hace nada, pero tus aldeanos seguirán cobrando oro y tu gente comiendo.'), h('button', { class: 'btn big', disabled: !canAct, onclick: () => ctx.onAction({ type: 'pass' }) }, '⏭ Pasar el turno'));
  else body = marketPanel(state, ctx.onAction, !canAct);

  return h('div', { class: 'screen game' },
    h('div', { class: 'topbar' },
      h('button', { class: 'btn mini', onclick: ctx.onMenu }, '☰ Menú'),
      turnBar(state),
      h('div', { class: 'speed' },
        h('label', {}, 'Animaciones ', h('select', { onchange: (e) => ctx.onSpeed(e.target.value) },
          ['normal', 'fast', 'off'].map((v) => h('option', { value: v, selected: ctx.speed === v }, { normal: 'normales', fast: 'rápidas', off: 'sin animar' }[v])))),
        h('button', { class: 'btn mini', onclick: ctx.onSkip, title: 'Omitir la animación en curso' }, '⏩ Omitir'))),
    ctx.banner ? h('div', { class: 'banner' }, ctx.banner) : null,
    h('div', { class: 'players' }, playerPanel(state, 0), playerPanel(state, 1)),
    h('div', { class: 'lower' },
      h('div', { class: 'panel actions' },
        h('div', { class: 'tabs' }, tabs.map(([id, label]) => h('button', { class: `tab ${tab === id ? 'sel' : ''}`, disabled: !humanTurn, onclick: () => ctx.onTab(id) }, label))),
        h('div', { class: 'reject', role: 'alert' }, ctx.reject || ''),
        body),
      h('div', { class: 'panel log' },
        h('h3', {}, '📜 Registro'),
        h('ul', { id: 'log-list' }, ctx.log.slice(-60).map((l) => h('li', { class: l.cls || '' }, l.text, l.view || null))))));
}

export function endScreen({ state, newAchievements, onMenu, onAgain, onReplay, again = null, exit = null }) {
  const r = state.result;
  const winner = r.winner == null ? null : state.players[r.winner];
  const humanWon = winner && !winner.isAI;
  const rows = [
    ['Puntos finales', (s, i) => fmt(r.finalScores[i])],
    ['Acciones realizadas', (s) => fmt(Object.values(s.actions).reduce((a, b) => a + b, 0))],
    ['Oro ganado', (s) => fmt(s.goldEarned)],
    ['Oro gastado', (s) => fmt(s.goldSpent)],
    ['Bajas causadas', (s) => fmt(totalCasualties(s.casualtiesCaused))],
    ['Bajas sufridas', (s) => fmt(totalCasualties(s.casualtiesSuffered))],
    ['Daño causado al castillo', (s) => fmt(s.castleDamageDealt)],
    ['Vida reconstruida', (s) => fmt(s.castleRepaired)],
    ['Guardias matados', (s) => fmt(s.guardsKilled)],
    ['Duelos: guardias matados / evadidos / asesino muerto', (s) => `${s.duels.killedGuard} / ${s.duels.evaded} / ${s.duels.assassinDied}`],
    ['Invasiones lanzadas', (s) => fmt(s.invasionsLaunched)],
    ['Muertes por hambruna', (s) => fmt(s.starvationDeaths)],
    ['Primer ataque (turno)', (s) => (s.firstAttackTurn ? s.firstAttackTurn : '—')],
    ['Turnos en fase final', (s) => fmt(s.turnsInFinalPhase)],
  ];
  const actionNames = { buy: 'Compras', train: 'Reclutar', repair: 'Reconstruir', invade: 'Invasiones', shoot: 'Disparos', bombard: 'Bombardeos', infiltrate: 'Infiltraciones', pass: 'Pasar' };
  return h('div', { class: 'screen center end' },
    h('div', { class: `panel end-panel ${humanWon ? 'win' : winner ? 'lose' : 'draw'}` },
      h('div', { class: 'end-icon' }, winner ? (humanWon ? '🏆' : '💀') : '🤝'),
      h('h1', {}, winner ? `¡Gana ${winner.name}!` : 'Empate'),
      h('h3', {}, REASON_TEXT[r.reason] || r.reason, ` · ${state.log.length} acciones`),
      h('table', { class: 'stats-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Estadísticas de la partida'), h('th', {}, state.players[0].name), h('th', {}, state.players[1].name))),
        h('tbody', {}, rows.map(([label, fn]) => h('tr', {}, h('td', {}, label), h('td', {}, fn(r.stats[0], 0)), h('td', {}, fn(r.stats[1], 1)))),
          h('tr', { class: 'sub' }, h('td', { colspan: 3 }, 'Acciones por tipo')),
          Object.entries(actionNames).map(([k, label]) => h('tr', {}, h('td', {}, label), h('td', {}, r.stats[0].actions[k] || 0), h('td', {}, r.stats[1].actions[k] || 0))))),
      newAchievements && newAchievements.length
        ? h('div', { class: 'ach-new' }, h('h3', {}, '🏅 ¡Logros desbloqueados!'), newAchievements.map((a) => h('div', { class: 'ach' }, h('strong', {}, ACHIEVEMENTS[a.id].name), h('small', {}, ACHIEVEMENTS[a.id].desc))))
        : null,
      h('div', { class: 'row-buttons' },
        h('button', { class: 'btn', onclick: onReplay }, '🎞️ Ver repetición'),
        h('button', { class: 'btn primary', onclick: onAgain }, again ? again.label : '🔁 Jugar otra vez'),
        exit ? h('button', { class: 'btn', onclick: exit.fn }, exit.label) : null,
        h('button', { class: 'btn', onclick: onMenu }, '☰ Menú'))));
}

export function settingsScreen({ settings, unlocked, progress, onChange, onClear, onBack, onAchReset }) {
  const row = (label, control) => h('label', { class: 'setting' }, label, control);
  const sound = h('input', { type: 'checkbox', checked: settings.sound !== false, onchange: (e) => onChange({ sound: e.target.checked }) });
  const speed = h('select', { onchange: (e) => onChange({ animationSpeed: e.target.value }) },
    ['normal', 'fast', 'off'].map((v) => h('option', { value: v, selected: (settings.animationSpeed || 'normal') === v }, { normal: 'Normales', fast: 'Rápidas', off: 'Sin animaciones' }[v])));
  const have = new Set(unlocked.map((a) => a.id));
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel setup' },
      h('h2', {}, '⚙️ Ajustes'),
      row('Sonido', sound),
      row('Velocidad de las animaciones', speed),
      h('h3', {}, '🏅 Logros'),
      h('p', { class: 'hint' }, `${have.size} de ${Object.keys(ACHIEVEMENTS).length} logros obtenidos`, progress ? ` · Partidas contra la IA: ${progress.gamesPlayed} · Racha de victorias: ${progress.winStreak}` : ''),
      ...[...new Set(Object.values(ACHIEVEMENTS).map((a) => a.group))].map((group) => h('div', {},
        h('h4', { class: 'ach-group' }, group),
        h('div', { class: 'ach-list' }, Object.entries(ACHIEVEMENTS).filter(([, a]) => a.group === group).map(([id, a]) => h('div', { class: `ach ${have.has(id) ? 'got' : ''}` }, h('strong', {}, `${have.has(id) ? '✔' : '🔒'} ${a.name}`), h('small', {}, a.desc)))))),
      h('div', { class: 'row-buttons' },
        h('button', { class: 'btn', onclick: onBack }, '← Volver'),
        h('button', { class: 'btn danger', onclick: onClear }, '🗑 Borrar datos guardados'))));
}
