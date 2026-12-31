// Tutorial guiado de cinco pasos (FR-019) con una mini-partida de práctica de valores fijos.

import { h } from './dom.js';

export const TUTORIAL_START = {
  castleHp: 3000, gold: 1500, food: 4000, villagers: 1200, soldiers: 300,
  archers: 60, catapults: 1, guards: 5, assassins: 1,
};

export const STEPS = [
  {
    title: '1. Tu reino y la economía',
    icon: '🏰',
    body: [
      'Cada jugador tiene un castillo con puntos de vida ❤️, un rey 👑 y su población.',
      'Al empezar tu turno llegan entre 100 y 400 aldeanos nuevos 🧑‍🌾 y todos ellos te dan oro 🪙 (un cuarto de oro por aldeano).',
      'Toda tu población come 🍞 cada turno, y los soldados, arqueros, guardias y asesinos comen el doble. Si falta comida hay hambruna y muere parte de tu gente.',
      'Ves todos los datos de tu rival: aquí no hay secretos.',
    ],
  },
  {
    title: '2. Una acción por turno',
    icon: '☝️',
    body: [
      'En tu turno haces UNA sola acción y pasa el turno al rival.',
      'Puedes comprar, reclutar, reconstruir, atacar (con un solo tipo de ataque) o pasar.',
      'Si intentas algo imposible, el juego te explica por qué y no pierdes el turno.',
    ],
  },
  {
    title: '3. El mercado',
    icon: '🛒',
    body: [
      'En el mercado compras comida, arcos, catapultas, guardias reales y asesinos. Los precios suben y bajan cada turno: ▲ más caro, ▼ más barato.',
      'Cada arco convierte a un aldeano en arquero. Las catapultas son muy caras y cada una cuesta más cuantas más tengas.',
      '«Reclutar» convierte aldeanos en soldados; «Reconstruir» recupera vida del castillo a cambio de oro.',
    ],
  },
  {
    title: '4. Los ataques',
    icon: '⚔️',
    body: [
      '🛡️ Invasión: tus soldados luchan contra los suyos. Si los superas y casi no quedan defensores, conquistas el castillo y ganas.',
      '🏹 Arqueros: matan sobre todo aldeanos, soldados y otros arqueros. 🪨 Catapultas: destruyen la vida del castillo (si llega a 0, ganas).',
      'Antes de atacar verás un rango de bajas o una probabilidad: el azar es limitado y siempre visible.',
    ],
  },
  {
    title: '5. Asesinos, guardias y victoria',
    icon: '🗡️',
    body: [
      'Un asesino se enfrenta uno a uno a los guardias reales del rival. En cada duelo puede evadir al guardia, matarlo o morir. Si supera a todos, mata al rey y ganas.',
      'Cuantos más guardias reales tenga el rival, mucho más difícil es que un asesino llegue hasta el rey.',
      'Hay tres vías de victoria: destruir el castillo, invadirlo con éxito o asesinar al rey.',
      'Si se acaban las rondas, gana quien tenga más puntos. Al final hay una FASE FINAL con reglas que aceleran la partida.',
      'Ahora practica con una partida corta. ¡Suerte!',
    ],
  },
];

export function tutorialView({ step, onNext, onPrev, onExit, onPractice }) {
  const s = STEPS[step];
  const last = step === STEPS.length - 1;
  return h('div', { class: 'screen center' },
    h('div', { class: 'panel tutorial' },
      h('div', { class: 'tutorial-icon' }, s.icon),
      h('h2', {}, s.title),
      h('ul', {}, s.body.map((t) => h('li', {}, t))),
      h('div', { class: 'tutorial-dots' }, STEPS.map((_, i) => h('span', { class: i === step ? 'on' : '' }))),
      h('div', { class: 'row-buttons' },
        h('button', { class: 'btn', onclick: onExit }, 'Salir'),
        h('button', { class: 'btn', disabled: step === 0, onclick: onPrev }, '← Anterior'),
        last ? h('button', { class: 'btn primary', onclick: onPractice }, 'Practicar una partida →') : h('button', { class: 'btn primary', onclick: onNext }, 'Siguiente →'))));
}
