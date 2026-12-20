// План озвучки: які кліпи (public/voice/<ім'я>.mp3) програти на яку подію.
// Лише публічні події — однакові для всіх, жодних приватних повідомлень.
import manifest from "../../public/voice/manifest.json";

// кліпи з номером гравця записані цілими фразами: <фраза>_nNN
const withSeat = (base, seat) => `${base}_n${String(seat).padStart(2, "0")}`;

// Ранкові новини: «Час новин» + сюжет ночі
export function newsClips(deaths = [], causes = [], saves = []) {
  const clips = ["news_time"];
  if (!deaths.length) {
    if (saves.length) clips.push(withSeat("news_nothing", saves[0].seat)); // «нічого не трапилось завдяки лікарю, який врятував гравця…»
    else clips.push("news_nothing");
    return clips;
  }
  const byMafia = causes.filter((c) => (c.by || []).includes("mafia") && !(c.by || []).includes("maniac"));
  const byManiac = causes.filter((c) => (c.by || []).includes("maniac") && !(c.by || []).includes("mafia"));
  const both = causes.filter((c) => (c.by || []).includes("mafia") && (c.by || []).includes("maniac"));
  const parts = [];
  for (const c of both) parts.push(["news_both_killed", c.seat]);
  for (const c of byMafia) parts.push(["news_mafia_shot", c.seat]);
  for (const c of byManiac) parts.push([parts.length ? "news_and_maniac" : "news_maniac_stab", c.seat]);
  const save = saves[0];
  if (save && parts.length === 1) {
    // один загиблий + порятунок: «…мафія застрелила №X, а лікар врятував від маніяка №Y» (і навпаки)
    if (byMafia.length && save.by === "maniac") parts.push(["news_mafia_and_doctors_save_from_maniac", save.seat]);
    else if (byManiac.length && save.by === "mafia") parts.push(["news_maniac_and_doctors_save_from_mafia", save.seat]);
  }
  for (const [name, seat] of parts) clips.push(withSeat(name, seat));
  return clips;
}

// Вирок
export function verdictClips({ kind, seat, viaMayor } = {}) {
  if (kind === "no_nominees") return ["vote_none"];
  if (kind === "exec") return [withSeat(viaMayor ? "verdict_tie_mayor" : "verdict_hanged", seat)];
  if (kind === "saved") return [withSeat("verdict_saved", seat)];
  if (kind === "tie") return ["verdict_tie"];
  return ["verdict_nobody_voted"];
}

export const winClips = (w) => ({ mafia: ["win_mafia"], civilians: ["win_civilians"], maniac: ["win_maniac"] })[w] || null;

// Кліпи для переходу у фазу. speaker — номер гравця зі словом (takefloor / lastword_pick).
export function phaseClips({ phase, day, data, speaker }) {
  switch (phase) {
    case "prep_night":
      return ["night_start"];
    case "prep_morning":
      return ["morning_start"];
    case "news":
      return day >= 2 ? newsClips(data?.deaths, data?.causes, data?.saves) : null;
    case "discussion":
      return ["discussion"];
    case "takefloor":
      return speaker != null ? [withSeat("floor", speaker)] : null;
    case "lastword_pick":
      return speaker != null ? [withSeat("lastword", speaker)] : null;
    case "prep_vote":
      return ["vote_prepare"];
    case "verdict":
      return ["verdict_done"];
    case "verdict_result":
      return verdictClips(data?.result || data?.vr || {});
    default:
      return null;
  }
}

export const GAP = 0.05;
export function clipsSeconds(clips) {
  if (!clips?.length) return 0;
  return clips.reduce((s, c) => s + (manifest[c] || 0), 0) + GAP * (clips.length - 1);
}
export const hasClip = (name) => name in manifest;
// наперед вантажимо лише фіксовані кліпи; кліпи з номерами (_nNN) — на вимогу, щоб не тримати ~100 МБ декодованого звуку
export const ALL_CLIPS = Object.keys(manifest).filter((n) => !/_n\d\d$/.test(n));
