// Звуки сайту. Береться файл /sounds/<ім'я>.mp3; якщо його ще немає — грає простий синтезований сигнал.
// Гучність і "вимкнути звук" зберігаються в браузері (на кожному пристрої окремо).

const KEY_VOL = "mafia.volume";
const KEY_MUTE = "mafia.muted";

function read(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {}
}

export function getVolume() {
  if (typeof window === "undefined") return 0.6;
  const v = parseFloat(read(KEY_VOL, "0.6"));
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.6;
}
export function setVolume(v) {
  write(KEY_VOL, Math.min(1, Math.max(0, v)));
}
export function isMuted() {
  if (typeof window === "undefined") return false;
  return read(KEY_MUTE, "0") === "1";
}
export function setMuted(m) {
  write(KEY_MUTE, m ? "1" : "0");
}

let ctx = null;
function audioCtx() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

// Браузер дозволяє звук лише після першої дії користувача — "розблоковуємо" при першому кліку.
if (typeof window !== "undefined") {
  const unlock = () => {
    audioCtx();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

// Синтезовані сигнали-заглушки: [частота, тривалість c, тип, гучність, зсув частоти, початок c]
const SYNTH = {
  owl: [[420, 0.35, "sine", 0.5, -90, 0], [380, 0.5, "sine", 0.5, -90, 0.5]],
  rooster: [[500, 0.18, "sawtooth", 0.25, 250, 0], [700, 0.25, "sawtooth", 0.25, 300, 0.2], [650, 0.4, "sawtooth", 0.25, -250, 0.5]],
  news: [[660, 1.2, "sine", 0.5, 0, 0], [990, 1.0, "sine", 0.25, 0, 0]],
  floor: [[880, 0.25, "sine", 0.5, 0, 0], [1320, 0.35, "sine", 0.4, 0, 0.15]],
  vote: [[140, 0.18, "square", 0.5, -60, 0], [140, 0.22, "square", 0.5, -60, 0.28]],
  tick: [0, 1, 2, 3, 4].map((at) => [1300, 0.05, "square", 0.18, 0, at]),
  invite: [[740, 0.18, "sine", 0.5, 0, 0], [988, 0.3, "sine", 0.5, 0, 0.18]],
  start: [[392, 0.18, "triangle", 0.5, 0, 0], [494, 0.18, "triangle", 0.5, 0, 0.18], [587, 0.4, "triangle", 0.5, 0, 0.36]],
  gallows: [[90, 0.5, "sawtooth", 0.5, -40, 0]],
  win: [[523, 0.18, "triangle", 0.5, 0, 0], [659, 0.18, "triangle", 0.5, 0, 0.18], [784, 0.18, "triangle", 0.5, 0, 0.36], [1047, 0.6, "triangle", 0.5, 0, 0.54]],
  lose: [[392, 0.25, "triangle", 0.5, 0, 0], [330, 0.25, "triangle", 0.5, 0, 0.25], [262, 0.6, "triangle", 0.5, 0, 0.5]],
  select: [[600, 0.06, "square", 0.2, 0, 0]],
  shot: [[120, 0.25, "sawtooth", 0.6, -80, 0]],
  knife: [[1800, 0.15, "sawtooth", 0.2, -1200, 0]],
  check: [[800, 0.1, "sine", 0.4, 0, 0], [1100, 0.15, "sine", 0.4, 0, 0.12]],
  heal: [[440, 0.5, "sine", 0.4, 220, 0]],
  protect: [[330, 0.5, "triangle", 0.4, 110, 0]],
};

const activeSynth = new Map(); // ім'я -> осцилятори, які зараз грають

function synth(name, volume, offset = 0) {
  const c = audioCtx();
  const notes = SYNTH[name];
  if (!c || !notes) return;
  const t0 = c.currentTime - offset;
  const list = [];
  activeSynth.set(name, list);
  for (const [freq, dur, type, gain, slide, at] of notes) {
    if (at < offset - 0.01) continue; // ця нота вже "відіграла" до паузи
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0 + at);
    if (slide) o.frequency.linearRampToValueAtTime(Math.max(30, freq + slide), t0 + at + dur);
    const peak = gain * volume;
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.linearRampToValueAtTime(peak, t0 + at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    o.connect(g).connect(c.destination);
    o.start(t0 + at);
    o.stop(t0 + at + dur + 0.05);
    list.push(o);
  }
}

// Чи існує файл звуку: перевіряємо один раз за ім'я.
const fileExists = new Map();
async function hasFile(name) {
  if (!fileExists.has(name)) {
    fileExists.set(
      name,
      fetch(`/sounds/${name}.mp3`, { method: "HEAD" })
        .then((r) => r.ok)
        .catch(() => false)
    );
  }
  return fileExists.get(name);
}

const playing = new Map(); // ім'я -> Audio, що зараз грає

// offset (с) — почати не з початку (потрібно після паузи).
export async function play(name, { offset = 0 } = {}) {
  if (typeof window === "undefined" || isMuted()) return;
  const volume = getVolume();
  if (volume <= 0) return;
  try {
    if (await hasFile(name)) {
      const a = new Audio(`/sounds/${name}.mp3`);
      a.volume = volume;
      if (offset > 0) a.currentTime = offset;
      playing.set(name, a);
      await a.play();
    } else {
      synth(name, volume, offset);
    }
  } catch {
    // автозапуск заблоковано браузером — мовчки пропускаємо
  }
}

// Зупинити звук, що грає (наприклад, п'ятисекундний "тік" на паузі).
export function stop(name) {
  const a = playing.get(name);
  if (a) {
    a.pause();
    playing.delete(name);
  }
  for (const o of activeSynth.get(name) || []) {
    try {
      o.stop();
    } catch {}
  }
  activeSynth.delete(name);
}
