// Ilustraciones SVG propias (sin archivos externos ni licencias). Devuelven cadenas SVG.

/** Castillo con tres estados de daño según la fracción de vida (0..1). */
export function castleSVG(frac, color = '#4a86e0') {
  const f = Math.max(0, Math.min(1, frac));
  const stone = '#9aa3b5';
  const stoneDark = '#6f7889';
  const level = f > 0.66 ? 0 : f > 0.33 ? 1 : 2;
  const cracks =
    level >= 1
      ? `<path d="M62 90 l8 14 -6 10 9 14" stroke="#2a2f3a" stroke-width="2" fill="none"/>
         <path d="M132 84 l-7 12 8 10 -5 14" stroke="#2a2f3a" stroke-width="2" fill="none"/>`
      : '';
  const leftTower = level >= 2
    ? `<polygon points="30,60 30,50 40,56 46,46 54,60" fill="${stone}"/><rect x="30" y="60" width="26" height="80" fill="${stone}"/>`
    : `<rect x="28" y="40" width="30" height="100" fill="${stone}"/>
       <rect x="28" y="30" width="8" height="12" fill="${stone}"/><rect x="40" y="30" width="8" height="12" fill="${stone}"/><rect x="52" y="30" width="6" height="12" fill="${stone}"/>`;
  const fire = level >= 2
    ? `<g class="flames"><path d="M44 52 q-6 -14 2 -22 q2 8 8 10 q-2 6 -2 12z" fill="#ff9d2e"/><path d="M148 70 q-6 -12 2 -20 q2 7 7 9 q-2 5 -2 11z" fill="#ffd24a"/></g>`
    : '';
  const rightTop = level >= 1
    ? `<rect x="140" y="60" width="30" height="80" fill="${stone}"/><polygon points="140,60 148,52 156,62 164,54 170,60" fill="${stone}"/>`
    : `<rect x="140" y="40" width="30" height="100" fill="${stone}"/>
       <rect x="140" y="30" width="8" height="12" fill="${stone}"/><rect x="152" y="30" width="8" height="12" fill="${stone}"/><rect x="164" y="30" width="6" height="12" fill="${stone}"/>`;
  return `<svg viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg" class="castle-svg" role="img" aria-label="Castillo">
    <rect x="0" y="138" width="200" height="12" fill="#3d5a3a"/>
    ${leftTower}${rightTop}
    <rect x="56" y="64" width="86" height="76" fill="${stoneDark}"/>
    <rect x="56" y="54" width="10" height="12" fill="${stoneDark}"/><rect x="72" y="54" width="10" height="12" fill="${stoneDark}"/>
    <rect x="88" y="54" width="10" height="12" fill="${stoneDark}"/><rect x="104" y="54" width="10" height="12" fill="${stoneDark}"/>
    <rect x="120" y="54" width="10" height="12" fill="${stoneDark}"/>
    <path d="M84 140 v-34 a15 15 0 0 1 30 0 v34z" fill="#3a2a1a"/>
    <rect x="36" y="76" width="8" height="16" rx="3" fill="#20242c"/><rect x="148" y="76" width="8" height="16" rx="3" fill="#20242c"/>
    <line x1="43" y1="30" x2="43" y2="12" stroke="#ddd" stroke-width="2"/><polygon points="43,12 66,18 43,24" fill="${color}"/>
    ${cracks}${fire}
  </svg>`;
}

export const KING_ICON = { treasurer: '👑💰', sage: '👑📜', archer: '👑🏹', besieger: '👑🪨' };

export const UNIT_ICON = {
  villagers: '🧑‍🌾',
  soldiers: '🛡️',
  archers: '🏹',
  catapults: '🪨',
  guards: '💂',
  assassins: '🗡️',
  gold: '🪙',
  food: '🍞',
  hp: '❤️',
};
