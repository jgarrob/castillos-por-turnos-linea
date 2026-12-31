// Animaciones CSS/SVG con modo rápido y omitir (FR-018). Velocidad: 'normal' | 'fast' | 'off'.

import { play } from './audio.js';
import { fmt } from './format.js';

let speed = 'normal';
export function setSpeed(s) {
  speed = s;
  document.documentElement.style.setProperty('--speed', s === 'fast' ? '0.45' : s === 'off' ? '0.01' : '1');
}
export const getSpeed = () => speed;

let skipFlag = false;
export function skip() {
  skipFlag = true;
}

/** Espera `ms` (escalado por la velocidad). Se puede omitir con skip(). */
export function wait(ms) {
  const scaled = speed === 'off' ? 0 : speed === 'fast' ? ms * 0.4 : ms;
  if (skipFlag) return Promise.resolve();
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (skipFlag || performance.now() - t0 >= scaled) return resolve();
      requestAnimationFrame(tick);
    };
    tick();
  });
}
export function resetSkip() {
  skipFlag = false;
}

function dur(ms) {
  return speed === 'off' ? 0 : speed === 'fast' ? ms * 0.45 : ms;
}

export function shake(el) {
  if (!el || speed === 'off') return;
  el.animate(
    [
      { transform: 'translate(0,0)' }, { transform: 'translate(-7px,2px)' }, { transform: 'translate(6px,-3px)' },
      { transform: 'translate(-5px,3px)' }, { transform: 'translate(4px,-2px)' }, { transform: 'translate(0,0)' },
    ],
    { duration: dur(450), easing: 'ease-out' }
  );
}

export function flash(el, color = 'rgba(255,80,60,0.55)') {
  if (!el || speed === 'off') return;
  el.animate(
    [{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: `0 0 40px 10px ${color}` }, { boxShadow: `0 0 0 0 ${color}` }],
    { duration: dur(650) }
  );
}

/** Número flotante sobre un elemento (bajas, daño, oro). */
export function floatText(target, text, cls = 'loss') {
  if (!target || speed === 'off') return;
  const r = target.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = `float-text ${cls}`;
  el.textContent = text;
  el.style.left = `${r.left + r.width / 2 + (Math.random() * 60 - 30)}px`;
  el.style.top = `${r.top + r.height * 0.35}px`;
  document.body.append(el);
  const a = el.animate(
    [{ transform: 'translate(-50%,0)', opacity: 0 }, { transform: 'translate(-50%,-14px)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-70px)', opacity: 0 }],
    { duration: dur(1500), easing: 'ease-out' }
  );
  a.onfinish = () => el.remove();
  a.oncancel = () => el.remove();
}

/** Proyectil (emoji) de un elemento a otro. Devuelve una promesa que se cumple al llegar. */
export function projectile(from, to, emoji, { arc = 60, ms = 650, count = 1 } = {}) {
  if (!from || !to || speed === 'off') return Promise.resolve();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const runs = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'projectile';
    el.textContent = emoji;
    document.body.append(el);
    const sx = a.left + a.width / 2, sy = a.top + a.height / 2;
    const ex = b.left + b.width / 2 + (Math.random() * 50 - 25), ey = b.top + b.height / 2 + (Math.random() * 40 - 20);
    const mx = (sx + ex) / 2, my = Math.min(sy, ey) - arc;
    const anim = el.animate(
      [
        { transform: `translate(${sx}px,${sy}px)`, opacity: 1 },
        { transform: `translate(${mx}px,${my}px)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${ex}px,${ey}px)`, opacity: 0.9 },
      ],
      { duration: dur(ms), delay: dur(i * 110), easing: 'ease-in-out', fill: 'both' }
    );
    runs.push(
      anim.finished.catch(() => {}).then(() => el.remove())
    );
  }
  return Promise.all(runs);
}

function panelOf(root, idx) {
  return root.querySelector(`[data-player="${idx}"]`);
}
function castleOf(root, idx) {
  return panelOf(root, idx)?.querySelector('.castle-art');
}

/** Efectos visuales y sonoros de una acción ya resuelta. */
export async function playEffects(root, state, action, res, actorIdx) {
  const foeIdx = 1 - actorIdx;
  const mine = castleOf(root, actorIdx);
  const theirs = castleOf(root, foeIdx);
  const evs = res.events || [];
  const dmg = evs.find((e) => e.kind === 'castleDamage');
  const cas = evs.filter((e) => e.kind === 'casualties' && e.amount > 0);

  switch (action.type) {
    case 'buy':
    case 'train':
    case 'repair':
      play(action.type === 'buy' ? 'coin' : 'click');
      floatText(mine, action.type === 'repair' ? '🔧 reparado' : action.type === 'train' ? '🛡️ nuevos soldados' : '🪙 comprado', 'gain');
      await wait(450);
      break;
    case 'shoot':
      play('arrow');
      await projectile(mine, theirs, '🏹', { count: 5, ms: 600, arc: 40 });
      play('hurt');
      shake(theirs);
      break;
    case 'bombard':
      play('boom');
      await projectile(mine, theirs, '🪨', { count: Math.min(5, Math.max(1, action.catapults)), ms: 800, arc: 110 });
      play('boom');
      shake(theirs);
      flash(theirs);
      break;
    case 'invade':
      play('clash');
      await projectile(mine, theirs, '⚔️', { count: 3, ms: 700, arc: 20 });
      shake(theirs);
      flash(theirs, 'rgba(255,200,60,0.5)');
      break;
    case 'infiltrate':
      play('dagger');
      await projectile(mine, theirs, '🗡️', { count: 1, ms: 900, arc: 30 });
      shake(theirs);
      break;
    default:
      break;
  }
  if (dmg) floatText(theirs, `−${fmt(dmg.amount)} ❤️`, 'loss');
  for (const c of cas.slice(0, 3)) {
    const target = castleOf(root, c.target ?? foeIdx);
    floatText(target, `−${fmt(c.amount)} bajas`, 'loss');
  }
  await wait(350);
}
