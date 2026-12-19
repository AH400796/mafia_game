// Озвучка фраз ведучого через Google Cloud Text-to-Speech (Gemini TTS).
// Запуск:  npm run voice               — озвучити фрази, яких ще немає у public/voice
//          npm run voice -- test_night — лише вказані id
//          npm run voice -- --force    — перезаписати наявні
//          (у PowerShell надійніше:  node scripts/make-voice.mjs --force)
//          npm run voice -- --dry      — лише показати запит, нічого не викликаючи
//
// Ключ береться з .env.local:  GOOGLE_TTS_API_KEY=...   (не комітити, не слати в чат)
// Якщо ключ API не підходить (помилка 401/403), можна використати токен gcloud:
//    GOOGLE_TTS_TOKEN=$(gcloud auth application-default print-access-token)
//    + GOOGLE_CLOUD_PROJECT=<id проєкту>
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// мінімальне читання .env.local (без залежностей)
for (const f of [".env.local", ".env"]) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const args = process.argv.slice(2);
// у PowerShell npm "з'їдає" --force, тому читаємо ще й змінну npm_config_force
const force = args.includes("--force") || process.env.npm_config_force === "true";
const dry = args.includes("--dry") || process.env.npm_config_dry === "true";
const only = args.filter((a) => !a.startsWith("--"));

const cfg = JSON.parse(fs.readFileSync(path.join(root, "scripts/voice-phrases.json"), "utf8"));
const outDir = path.join(root, "public/voice");
fs.mkdirSync(outDir, { recursive: true });

const KEY = process.env.GOOGLE_TTS_API_KEY;
const TOKEN = process.env.GOOGLE_TTS_TOKEN;
const PROJECT = process.env.GOOGLE_CLOUD_PROJECT;
if (!dry && !KEY && !TOKEN) {
  console.error("Немає GOOGLE_TTS_API_KEY (або GOOGLE_TTS_TOKEN) у .env.local");
  process.exit(1);
}

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

async function synth(text, encoding) {
  const url = "https://texttospeech.googleapis.com/v1/text:synthesize" + (KEY && !TOKEN ? `?key=${encodeURIComponent(KEY)}` : "");
  const headers = { "Content-Type": "application/json" };
  if (TOKEN) {
    headers.Authorization = `Bearer ${TOKEN}`;
    if (PROJECT) headers["x-goog-user-project"] = PROJECT;
  }
  const body = {
    input: { prompt: cfg.style, text },
    voice: cfg.voice,
    audioConfig: { audioEncoding: encoding },
  };
  if (dry) {
    console.log("POST", url.replace(/key=.*/, "key=***"), "\n" + JSON.stringify(body, null, 2));
    return null;
  }
  const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json?.error?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return Buffer.from(json.audioContent, "base64");
}

const list = cfg.phrases.filter((p) => !only.length || only.includes(p.id));
if (!list.length) {
  console.error("Немає фраз для озвучення (перевір id).");
  process.exit(1);
}

for (const p of list) {
  const mp3 = path.join(outDir, `${p.id}.mp3`);
  if (fs.existsSync(mp3) && !force && !dry) {
    console.log(`• ${p.id}: вже є (пропускаю, --force щоб перезаписати)`);
    continue;
  }
  try {
    let audio;
    try {
      audio = await synth(p.text, "MP3");
      if (audio) fs.writeFileSync(mp3, audio);
    } catch (e) {
      if (e.status !== 400) throw e;
      // MP3 не підтримано моделлю — беремо WAV і конвертуємо
      audio = await synth(p.text, "LINEAR16");
      const wav = path.join(outDir, `${p.id}.wav`);
      fs.writeFileSync(wav, audio);
      if (hasFfmpeg()) {
        execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame", "-q:a", "3", mp3]);
        fs.unlinkSync(wav);
      } else {
        console.warn(`  ffmpeg не знайдено, збережено ${p.id}.wav`);
      }
    }
    if (audio) console.log(`✓ ${p.id}: ${p.text}`);
  } catch (e) {
    console.error(`✗ ${p.id}: ${e.message}`);
    if (e.status === 401 || e.status === 403) {
      console.error("  Схоже, ключ API не має доступу до Gemini TTS. Спробуй токен gcloud (див. початок файлу).");
    }
    process.exitCode = 1;
  }
}
