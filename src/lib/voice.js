// Програвач озвучки: кліпи з /voice/ складаються в один безперервний потік через Web Audio API.
"use client";
import { audioCtx, getVoiceVolume, isMuted } from "./sound";
import { GAP, hasClip } from "./voicePlan";

const buffers = new Map(); // ім'я → Promise<AudioBuffer|null>
let current = []; // активні джерела

function load(name) {
  if (!buffers.has(name)) {
    buffers.set(
      name,
      (async () => {
        try {
          const ctx = audioCtx();
          const res = await fetch(`/voice/${name}.mp3`);
          if (!res.ok) return null;
          return await ctx.decodeAudioData(await res.arrayBuffer());
        } catch {
          return null;
        }
      })()
    );
  }
  return buffers.get(name);
}

export function stopVoice() {
  for (const s of current) {
    try {
      s.stop();
    } catch {}
  }
  current = [];
}

export function preloadVoice(names) {
  if (typeof window === "undefined") return;
  names.forEach((n) => hasClip(n) && load(n));
}

// Програти послідовність кліпів без пауз (попередню озвучку зупиняємо).
export async function playVoice(names) {
  if (typeof window === "undefined" || !names?.length) return;
  const vol = isMuted() ? 0 : getVoiceVolume();
  if (vol <= 0) return;
  const ctx = audioCtx();
  if (!ctx) return;
  stopVoice();
  const bufs = (await Promise.all(names.filter(hasClip).map(load))).filter(Boolean);
  if (!bufs.length) return;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  gain.connect(ctx.destination);
  let t = ctx.currentTime + 0.05;
  const mine = [];
  for (const b of bufs) {
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(gain);
    src.start(t);
    mine.push(src);
    t += b.duration + GAP;
  }
  current = mine;
}
