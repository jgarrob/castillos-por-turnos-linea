// Validación y saneado de nombres (spec 003 FR-002 y FR-019, research §4).
// Un nombre es TEXTO: se pinta siempre con textContent, nunca como HTML.

export const NAME_MAX = 16;

// letras (incluidas las acentuadas), números, espacios y signos básicos
const PERMITIDO = /^[\p{L}\p{N} .,_\-'·!?¡¿()]+$/u;

/** Devuelve { ok, name, error }. */
export function cleanName(raw) {
  if (typeof raw !== 'string') return { ok: false, name: '', error: 'Escribe un nombre.' };
  const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, name: '', error: 'Escribe un nombre.' };
  if ([...name].length > NAME_MAX) return { ok: false, name: '', error: `El nombre puede tener hasta ${NAME_MAX} caracteres.` };
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(name)) return { ok: false, name: '', error: 'El nombre tiene caracteres no permitidos.' };
  if (!PERMITIDO.test(name)) return { ok: false, name: '', error: 'Usa solo letras, números, espacios y signos sencillos.' };
  return { ok: true, name, error: '' };
}

/** Nombre a mostrar: si otra persona de la sala se llama igual, se añade un sufijo corto del id. */
export function uniqueName(name, id, sala = []) {
  const mismos = sala.filter((p) => p.name === name && p.id !== id);
  return mismos.length ? `${name} · ${String(id).replace(/[^a-z0-9]/gi, '').slice(-4).toLowerCase()}` : name;
}
