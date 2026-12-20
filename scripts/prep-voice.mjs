// Готує озвучку: voice-src/*.mp3 → public/voice/*.mp3 (моно, без тиші по краях) + public/voice/manifest.json (довжини, с).
// Запуск: node scripts/prep-voice.mjs   (потрібен ffmpeg у PATH)
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "voice-src");
const out = path.join(root, "public", "voice");
mkdirSync(out, { recursive: true });

// обрізаємо тишу на початку й у кінці (поріг -45 дБ), лишаємо ~30 мс запасу
const trim =
  "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03," +
  "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse";

// короткі fade-in/out на краях: прибирають клацання там, де кліп розрізано посеред звуку
const FADE_IN = 0.008;
const FADE_OUT = 0.04;
const probe = (f) =>
  parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim());

const manifest = {};
for (const f of readdirSync(src).filter((x) => x.endsWith(".mp3")).sort()) {
  const name = f.replace(/\.mp3$/, "");
  const dst = path.join(out, f);
  const tmp = path.join(out, `.tmp-${f}`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", path.join(src, f), "-af", trim, "-ac", "1", "-ar", "44100", "-b:a", "96k", tmp]);
  // реальна довжина за декодованим звуком (контейнер mp3 додає ~36 мс службової тиші)
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", tmp, "-ac", "1", "-ar", "44100", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  const d0 = raw.length / 2 / 44100;
  const fade = `afade=t=in:d=${FADE_IN},afade=t=out:st=${Math.max(0, d0 - FADE_OUT).toFixed(3)}:d=${FADE_OUT}`;
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", tmp, "-af", fade, "-ac", "1", "-b:a", "96k", dst]);
  unlinkSync(tmp);
  manifest[name] = Math.round(probe(dst) * 1000) / 1000;
}
writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Готово: ${Object.keys(manifest).length} кліпів → public/voice/`);
