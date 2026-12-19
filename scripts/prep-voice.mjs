// Готує озвучку: voice-src/*.mp3 → public/voice/*.mp3 (моно, без тиші по краях) + public/voice/manifest.json (довжини, с).
// Запуск: node scripts/prep-voice.mjs   (потрібен ffmpeg у PATH)
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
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

const manifest = {};
for (const f of readdirSync(src).filter((x) => x.endsWith(".mp3")).sort()) {
  const name = f.replace(/\.mp3$/, "");
  const dst = path.join(out, f);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-i", path.join(src, f), "-af", trim, "-ac", "1", "-ar", "44100", "-b:a", "96k", dst]);
  const d = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dst]).toString().trim();
  manifest[name] = Math.round(parseFloat(d) * 1000) / 1000;
}
writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Готово: ${Object.keys(manifest).length} кліпів → public/voice/`);
