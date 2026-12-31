// Pestañas del panel de acciones de la partida (spec 002, CTL-005).
// Al empezar cada turno se muestra «Atacar»; para comprar hay que pulsar la pestaña del mercado.

export const TABS = [
  { id: 'market', label: '🛒 Mercado y reclutamiento' },
  { id: 'attack', label: '⚔️ Atacar' },
  { id: 'pass', label: '⏭ Pasar' },
];

export const DEFAULT_TAB = 'attack';
