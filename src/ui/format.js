// Formato de números para toda la interfaz: separador de miles con punto (4.000).
// Es una función pura y sin DOM; el núcleo de reglas la usa para redactar los textos de eventos.

export function fmt(n) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  return sign + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Porcentaje entero, por ejemplo 0.406 → «41 %». */
export function pct(p) {
  return `${Math.round(p * 100)} %`;
}

/** Número con una cifra decimal y coma (por ejemplo 0,5); sin decimales si es entero. */
export function fmtDec(n) {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  if (Number.isInteger(v)) return fmt(v);
  const [int, dec] = String(Math.abs(v).toFixed(1)).split('.');
  return (v < 0 ? '-' : '') + fmt(Number(int)) + ',' + dec;
}
