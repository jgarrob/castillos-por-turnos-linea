// Efectos de sonido sintetizados con la API de audio del navegador (sin archivos externos).

let ctx = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = !!on;
}

function audio() {
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slideTo = null) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + when;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.18, when = 0) {
  const a = audio();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  s.buffer = buf;
  s.connect(g).connect(a.destination);
  s.start(a.currentTime + when);
}

const SOUNDS = {
  click: () => tone(520, 0.06, 'square', 0.05),
  coin: () => { tone(880, 0.08, 'square', 0.07); tone(1320, 0.12, 'square', 0.07, 0.07); },
  arrow: () => tone(1200, 0.25, 'sawtooth', 0.05, 0, 300),
  boom: () => { noise(0.45, 0.25); tone(90, 0.4, 'sine', 0.2, 0, 40); },
  clash: () => { noise(0.18, 0.18); tone(300, 0.1, 'square', 0.08); tone(220, 0.12, 'square', 0.08, 0.06); },
  dagger: () => tone(700, 0.2, 'triangle', 0.08, 0, 200),
  hurt: () => tone(200, 0.18, 'sawtooth', 0.1, 0, 90),
  alert: () => { tone(440, 0.15, 'square', 0.08); tone(330, 0.2, 'square', 0.08, 0.16); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.14)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.1, i * 0.18)),
};

export function play(name) {
  if (!enabled) return;
  try {
    (SOUNDS[name] || SOUNDS.click)();
  } catch {
    /* el sonido nunca debe romper el juego */
  }
}
