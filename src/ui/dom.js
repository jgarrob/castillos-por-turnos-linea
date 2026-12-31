// Ayudante mínimo para construir DOM sin librerías.
// h('div', { class: 'x', onclick: fn, dataset: {a: 1} }, hijo1, 'texto', [hijos...])

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) {
  el.replaceChildren();
  return el;
}

export function toInt(value, min = 0, max = Infinity) {
  const n = Math.floor(Number(String(value).replace(/\./g, '').replace(',', '.')));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}
