// Рух гри: фази, таймери, пауза, журнал. Сервер сам перемикає фази, коли час вийшов
// (перевірка відбувається при кожному запиті гравця).
import { clipsSeconds, newsClips, verdictClips } from "./voicePlan";
import { and, asc, eq, inArray } from "drizzle-orm";
import { games, gamePlayers, gameEvents, users, votes } from "../db/schema";
import { fmtSeat, ROLE_NAMES, PHASE_INFO, isMafiaRole, OFFLINE_AFTER_MS } from "./gameConfig";
import { resolveNight, applyDeaths, botsAct, allowedKinds } from "./night";
import { nightActions } from "../db/schema";
import { getDayView } from "./day";
import { loadNominees, resolveVote, getVoteView, flushVoteLog } from "./vote";
import { winnerIfDead, finishGame } from "./win";
import { getMarks } from "./marks";

const seatTag = (n) => `№${fmtSeat(n)}`;

// Обговорення першого (ознайомчого) дня: окреме налаштування, за замовчуванням 60% звичайного.
export const firstDayDiscussion = (t) => t.firstDayDiscussion ?? Math.round(t.discussion * 0.6);

// Порядок промов: починає гравець з номером, що дорівнює дню (по колу), далі за зростанням номерів.
export function speechOrder(day, aliveSeats, totalPlayers) {
  const sorted = [...aliveSeats].sort((a, b) => a - b);
  if (!sorted.length) return [];
  const start = (Math.max(0, day - 2) % totalPlayers) + 1; // перші промови (день 2) починає №1, далі зсув на одного щодня
  const idx = sorted.findIndex((s) => s >= start);
  const i = idx === -1 ? 0 : idx;
  return [...sorted.slice(i), ...sorted.slice(0, i)];
}

// Мінімальна тривалість, щоб озвучка встигла прозвучати (довжина кліпів + запас).
const voiceNeed = (clips, extra) => Math.ceil(clipsSeconds(clips) + extra);
const newsSeconds = (t, d) => Math.max(t.news, voiceNeed(newsClips(d?.deaths, d?.causes, d?.saves), 2));
const verdictSeconds = (t, d) => Math.max(t.warning, voiceNeed(verdictClips(d?.vr || {}), 1.5));

// Тривалість фази в секундах (для смуги прогресу на клієнті).
export function phaseSeconds(g) {
  const t = g.settings?.timers;
  if (!t) return null;
  switch (g.phase) {
    case "prep_night":
    case "prep_morning":
    case "prep_talk":
    case "prep_vote":
      return t.warning;
    case "night":
      return g.day === 1 ? t.firstNight : t.night;
    case "news":
      return g.day >= 2 ? newsSeconds(t, g.phaseData) : t.news;
    case "lastword":
      return t.lastWord;
    case "lastword_pick":
      return t.takeFloor;
    case "verdict":
      return t.warning;
    case "verdict_result":
      return verdictSeconds(t, g.phaseData);
    case "takefloor":
      return t.takeFloor;
    case "speech":
      return t.speech;
    case "discussion":
      return g.day === 1 ? firstDayDiscussion(t) : t.discussion;
    case "voting":
      return t.voting;
    default:
      return null;
  }
}

// Новини ранку: хто кого вбив (мафія/маніяк), без розкриття особистостей. Про порятунок лікаря публічно не пишемо.
function deathLines(deaths, causes, saves = []) {
  // saves — лише якщо ввімкнено «Оголошувати порятунок лікарем»
  const seatsSaved = [...new Set(saves.map((s) => s.seat))];
  if (!deaths.length) {
    if (seatsSaved.length) return [`Цієї ночі нічого не трапилось завдяки лікарю, який врятував гравця ${seatsSaved.map(seatTag).join(", ")}.`];
    return ["Ніч минула спокійно. Ніхто не загинув."];
  }
  const saveLines = saves.map((s) => `Лікар врятував від ${s.by === "mafia" ? "мафії" : "маніяка"} гравця ${seatTag(s.seat)}.`);
  if (!causes?.length) return [...deaths.map((s) => `Цієї ночі загинув гравець ${seatTag(s)}.`), ...saveLines];
  return [...causes.map((c) => {
    const by = c.by || [];
    if (by.includes("mafia") && by.includes("maniac")) return `Мафія і маніяк вбили гравця ${seatTag(c.seat)}.`;
    if (by.includes("maniac")) return `Маніяк зарізав гравця ${seatTag(c.seat)}.`;
    return `Мафія застрелила гравця ${seatTag(c.seat)}.`;
  }), ...saveLines];
}

// Після ходу промовця: записуємо результат (spoke/skipped) і передаємо слово наступному живому.
function nextSpeaker(g, aliveSeats, t, outcome, ev) {
  const { order, idx } = g.phaseData;
  const day = g.day;
  const spoke = [...(g.phaseData.spoke || [])];
  const skipped = [...(g.phaseData.skipped || [])];
  (outcome === "spoke" ? spoke : skipped).push(order[idx]);
  const events = [];
  if (outcome === "skipped") events.push(ev(`Гравець ${seatTag(order[idx])} не взяв слово.`, "day"));
  let i = idx + 1;
  while (i < order.length && !aliveSeats.includes(order[i])) i++;
  if (i < order.length) {
    events.push(ev(`Слово пропонується гравцю ${seatTag(order[i])}.`, "day"));
    return { phase: "takefloor", day, data: { order, idx: i, spoke, skipped }, seconds: t.takeFloor, events };
  }
  events.push(ev("Починається загальне обговорення.", "day"));
  return { phase: "discussion", day, data: { spoke, skipped }, seconds: t.discussion, events };
}

// Після останнього слова (чи відмови від нього): наступний із черги або кінець черги.
function nextLastWord(g, t, outcome, ev) {
  const { order, idx, after } = g.phaseData;
  const day = g.day;
  const spoke = [...(g.phaseData.spoke || [])];
  const skipped = [...(g.phaseData.skipped || [])];
  (outcome === "spoke" ? spoke : skipped).push(order[idx]);
  const events = [];
  if (outcome === "skipped") events.push(ev(`Гравець ${seatTag(order[idx])} відмовився від останнього слова.`, "day"));
  const keep = { ...(after ? { after } : {}), ...(g.phaseData.end ? { end: g.phaseData.end } : {}) };
  if (idx + 1 < order.length) {
    events.push(ev(`Останнє слово надається гравцю ${seatTag(order[idx + 1])}.`, "day"));
    return { phase: "lastword_pick", day, data: { order, idx: idx + 1, spoke, skipped, ...keep }, seconds: t.takeFloor, events };
  }
  if (after === "vote") {
    events.push(ev("Місто засинає.", "night", day + 1));
    return { phase: "prep_night", day: day + 1, data: null, seconds: t.warning, events };
  }
  return { phase: "prep_talk", day, data: null, seconds: t.warning, events };
}

// Наступна фаза після поточної. Повертає { phase, day, data, seconds, events }.
export function computeNext(g, aliveSeats, totalPlayers, extra = {}) {
  const t = g.settings.timers;
  const day = g.day;
  const ev = (text, period, d = day) => ({ text, period, day: d });

  switch (g.phase) {
    case "prep_night":
      return {
        phase: "night",
        day,
        data: null,
        seconds: day === 1 ? t.firstNight : t.night,
        events: day === 1 ? [ev("Перша ніч ознайомча: мафія знайомиться, нікого не вбивають.", "night")] : [],
      };
    case "night":
      return { phase: "prep_morning", day, data: null, seconds: t.warning, events: [] };
    case "prep_morning": {
      // перший ранок: ночі не було дій, новин нема — одразу загальне обговорення
      if (day === 1) {
        return {
          phase: "discussion",
          day,
          data: null,
          seconds: firstDayDiscussion(t),
          events: [
            ev("Настав ранок.", "day"),
            ev("Ознайомчий день: одне загальне обговорення, без промов, висування й голосування.", "day"),
            ev("Починається загальне обговорення.", "day"),
          ],
        };
      }
      const deaths = g.phaseData?.deaths || [];
      return {
        phase: "news",
        day,
        data: { deaths, causes: g.phaseData?.causes || [], saves: g.phaseData?.saves || [], ...(g.phaseData?.end ? { end: g.phaseData.end } : {}) },
        seconds: day >= 2 ? newsSeconds(t, { deaths, causes: g.phaseData?.causes, saves: g.phaseData?.saves }) : t.news,
        events: [
          ev("Настав ранок.", "day"),
          ...(day === 1
            ? [ev("Ознайомчий день: одне загальне обговорення, без промов, висування й голосування.", "day")]
            : deathLines(deaths, g.phaseData?.causes, g.phaseData?.saves || []).map((x) => ev(x, "day"))),
        ],
      };
    }
    case "news": {
      const deaths = g.phaseData?.deaths || [];
      if (deaths.length) {
        return {
          phase: "lastword_pick",
          day,
          data: { order: deaths, idx: 0, spoke: [], skipped: [], ...(g.phaseData?.end ? { end: g.phaseData.end } : {}) },
          seconds: t.takeFloor,
          events: [ev(`Останнє слово надається гравцю ${seatTag(deaths[0])}.`, "day")],
        };
      }
      return { phase: "prep_talk", day, data: null, seconds: t.warning, events: [] };
    }
    // гравець не вирішив / відмовився від останнього слова або вже його сказав
    case "lastword_pick":
      return nextLastWord(g, t, "skipped", ev);
    case "lastword":
      return nextLastWord(g, t, "spoke", ev);
    // голосування закінчилось: спершу підрахунок (вирок ще не оголошено)
    case "voting": {
      const vr = extra.voteResult;
      return {
        phase: "verdict",
        day,
        data: { tally: vr?.tally || [], vr: { executed: vr?.executed ?? null, savedId: vr?.savedId ?? null, kind: vr?.kind, seat: vr?.seat ?? null, viaMayor: !!vr?.viaMayor, events: vr?.events || [] } },
        seconds: t.warning,
        events: [ev("Голосування закінчено. Підрахунок голосів.", "day")],
      };
    }
    // потім оголошення вироку (саме тоді запис у журнал і загибель страченого)
    case "verdict":
      return {
        phase: "verdict_result",
        day,
        data: g.phaseData,
        seconds: verdictSeconds(t, g.phaseData),
        events: (g.phaseData?.vr?.events || []).map((x) => ev(x, "day")),
      };
    case "verdict_result": {
      const ex = g.phaseData?.vr?.executed;
      if (ex != null) {
        return {
          phase: "lastword_pick",
          day,
          data: { order: [ex], idx: 0, after: "vote", spoke: [], skipped: [], ...(g.phaseData?.end ? { end: g.phaseData.end } : {}) },
          seconds: t.takeFloor,
          events: [ev(`Останнє слово надається гравцю ${seatTag(ex)}.`, "day")],
        };
      }
      return { phase: "prep_night", day: day + 1, data: null, seconds: t.warning, events: [ev("Місто засинає.", "night", day + 1)] };
    }
    case "prep_talk": {
      if (day === 1) {
        return {
          phase: "discussion",
          day,
          data: null,
          seconds: firstDayDiscussion(t),
          events: [ev("Починається загальне обговорення.", "day")],
        };
      }
      const order = speechOrder(day, aliveSeats, totalPlayers);
      return {
        phase: "takefloor",
        day,
        data: { order, idx: 0, spoke: [], skipped: [] },
        seconds: t.takeFloor,
        events: [ev(`Слово пропонується гравцю ${seatTag(order[0])}.`, "day")],
      };
    }
    // гравець не встиг узяти слово — пропускає промову
    case "takefloor":
      return nextSpeaker(g, aliveSeats, t, "skipped", ev);
    // промова закінчилась (час вийшов або гравець завершив її)
    case "speech":
      return nextSpeaker(g, aliveSeats, t, "spoke", ev);
    case "discussion":
      if (day === 1) {
        return {
          phase: "prep_night",
          day: day + 1,
          data: null,
          seconds: t.warning,
          events: [ev("Місто засинає.", "night", day + 1)],
        };
      }
      return extra.nominees?.length
        ? {
            phase: "prep_vote",
            day,
            data: { nominees: extra.nominees },
            seconds: t.warning,
            events: [ev(`Кандидати на шибеницю: ${extra.nominees.map(seatTag).join(", ")}.`, "day")],
          }
        : {
            phase: "verdict_result",
            day,
            data: { tally: [], vr: { executed: null, savedId: null, kind: "no_nominees", seat: null, viaMayor: false, events: [] } },
            seconds: verdictSeconds(t, { vr: { kind: "no_nominees" } }),
            events: [ev("Кандидатур не висунуто. Голосування не відбудеться.", "day")],
          };
    case "prep_vote":
      return {
        phase: "voting",
        day,
        data: g.phaseData,
        seconds: t.voting,
        events: [ev("Починається голосування.", "day")],
      };
    default:
      return { phase: "prep_night", day: day + 1, data: null, seconds: t.warning, events: [ev("Місто засинає.", "night", day + 1)] };
  }
}

async function loadSeats(db, gameId) {
  const rows = await db
    .select({ seat: gamePlayers.seat, alive: gamePlayers.alive, status: gamePlayers.status })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), inArray(gamePlayers.status, ["accepted", "left"])));
  return {
    total: rows.length,
    alive: rows.filter((r) => r.alive && r.status === "accepted").map((r) => r.seat),
  };
}

// Якщо час поточної фази вийшов (і гра не на паузі) — переводимо гру далі.
export async function advanceIfDue(db, gameId) {
  for (let i = 0; i < 40; i++) {
    const [g] = await db.select().from(games).where(eq(games.id, gameId));
    if (!g || g.status !== "active" || !g.phase || g.pausedRemainingMs != null) return;
    if (!g.phaseEndsAt || g.phaseEndsAt.getTime() > Date.now()) return;

    const { total, alive } = await loadSeats(db, gameId);
    // додаткові дані для переходу: висунуті (кінець обговорення) і результат голосування
    const extra = {};
    if (g.phase === "discussion" && g.day >= 2) extra.nominees = await loadNominees(db, g);
    if (g.phase === "voting") extra.voteResult = await resolveVote(db, g);
    let next = computeNext(g, alive, total, extra);
    // кінець ночі: рахуємо результат (запис у базу — лише після успішного переходу)
    let nightResult = null;
    if (g.phase === "night") {
      nightResult = await resolveNight(db, g);
      next.data = {
        deaths: nightResult.deaths,
        causes: nightResult.causes,
        ...(g.settings?.announceHeal ? { saves: nightResult.saves } : {}),
      };
    }
    // умови перемоги: перевіряємо після загибелі (кінець ночі / шибениця); гра завершиться після прощальних слів
    let endW = null;
    if (g.phase === "prep_morning") endW = await winnerIfDead(db, gameId, g.phaseData?.deaths || []);
    else if (g.phase === "verdict" && g.phaseData?.vr?.executed != null)
      endW = await winnerIfDead(db, gameId, [g.phaseData.vr.executed]);
    if (endW) next.data = { ...(next.data || {}), end: endW };
    if (g.phaseData?.end && next.phase !== "lastword" && next.phase !== "lastword_pick") {
      next = { phase: "finished", day: g.day, data: null, seconds: 0, events: [] };
    }
    const endsAt = next.phase === "finished" ? null : new Date(g.phaseEndsAt.getTime() + next.seconds * 1000);

    // Умовне оновлення: якщо хтось інший уже перемкнув фазу, нічого не робимо.
    const done = await db
      .update(games)
      .set({ phase: next.phase, day: next.day, phaseData: next.data, phaseEndsAt: endsAt })
      .where(and(eq(games.id, gameId), eq(games.phase, g.phase), eq(games.phaseEndsAt, g.phaseEndsAt)))
      .returning({ id: games.id });
    if (!done.length) continue;
    if (next.phase === "finished") {
      await finishGame(db, gameId, g.phaseData.end);
      return;
    }

    // результати нічних дій і захисту адвоката — для статусів на іконках
    for (const r of nightResult?.results || []) {
      await db
        .update(nightActions)
        .set({ result: r.ok ? "ok" : "fail" })
        .where(
          and(
            eq(nightActions.gameId, gameId),
            eq(nightActions.night, g.day),
            eq(nightActions.actorId, r.actorId),
            eq(nightActions.kind, r.kind)
          )
        );
    }
    const vr = g.phase === "verdict" ? g.phaseData?.vr : null;
    if (vr?.savedId != null) {
      await db
        .update(nightActions)
        .set({ result: "ok" })
        .where(
          and(
            eq(nightActions.gameId, gameId),
            eq(nightActions.night, g.day),
            eq(nightActions.kind, "protect"),
            eq(nightActions.targetId, vr.savedId)
          )
        );
    }
    if (nightResult?.privateEvents.length) {
      await db
        .insert(gameEvents)
        .values(nightResult.privateEvents.map((e) => ({ gameId, day: g.day, period: "night", ...e })));
    }
    // ранок / шибениця: загиблі вибувають, при загибелі Боса чи мера призначається новий
    let extraEvents = [];
    if (g.phase === "prep_morning") {
      extraEvents = await applyDeaths(db, g, g.phaseData?.deaths || [], g.phaseData?.causes || [], { noSuccession: !!endW });
    } else if (vr?.executed != null) {
      extraEvents = await applyDeaths(db, g, [vr.executed], [{ seat: vr.executed, by: ["vote"] }], { noSuccession: !!endW });
    }
    if (g.phase === "verdict") await flushVoteLog(db, g); // хто за кого — лише після оголошення вироку
    if (next.events.length) {
      await db.insert(gameEvents).values(next.events.map((e) => ({ gameId, ...e })));
    }
    if (extraEvents.length) {
      await db
        .insert(gameEvents)
        .values(extraEvents.map((e) => ({ gameId, day: g.day, period: "day", ...e })));
    }
  }
}

// Початок гри: перша фаза та стартові записи журналу.
export async function initGame(db, gameId, timers) {
  const players = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, role: gamePlayers.role })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.status, "accepted")));
  const mafia = players
    .filter((p) => p.role === "boss" || p.role === "mafia")
    .sort((a, b) => a.seat - b.seat);

  await db
    .update(games)
    .set({
      phase: "prep_night",
      day: 1,
      phaseData: null,
      pausedRemainingMs: null,
      phaseEndsAt: new Date(Date.now() + timers.warning * 1000),
    })
    .where(eq(games.id, gameId));

  await db
    .update(gamePlayers)
    .set({ isMayor: true })
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.role, "mayor")));

  const rows = [
    { gameId, day: 1, period: "night", text: `Гра розпочалась. Гравців: ${players.length}.` },
    { gameId, day: 1, period: "night", text: "Місто засинає." },
  ];
  for (const p of players) {
    let text = `Ваша роль: ${ROLE_NAMES[p.role]}.`;
    if (p.role === "boss" || p.role === "mafia") {
      const team = mafia.map((m) => `${seatTag(m.seat)}${m.role === "boss" ? " (Бос)" : ""}`).join(", ");
      text += ` Команда мафії: ${team}.`;
    }
    rows.push({ gameId, day: 1, period: "night", text, toUserId: p.userId });
  }
  await db.insert(gameEvents).values(rows);
}

// Пауза: гра стоїть, поки хоч один гравець на паузі.
export async function resyncPause(db, gameId) {
  const [g] = await db.select().from(games).where(eq(games.id, gameId));
  if (!g || g.status !== "active") return;
  const paused = await db
    .select({ id: gamePlayers.id })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.active, true), eq(gamePlayers.paused, true)))
    .limit(1);
  if (paused.length && g.pausedRemainingMs == null) {
    const left = Math.max(0, (g.phaseEndsAt?.getTime() ?? Date.now()) - Date.now());
    await db.update(games).set({ pausedRemainingMs: left }).where(eq(games.id, gameId));
  } else if (!paused.length && g.pausedRemainingMs != null) {
    await db
      .update(games)
      .set({ pausedRemainingMs: null, phaseEndsAt: new Date(Date.now() + g.pausedRemainingMs) })
      .where(eq(games.id, gameId));
  }
}

// Хост достроково завершує гру, обравши переможця (одразу екран ролей і фанфари).
export async function finishEarly(db, userId, winner) {
  if (!["mafia", "civilians", "maniac"].includes(winner)) return { error: "Оберіть переможця", status: 400 };
  const [row] = await db
    .select({ gameId: games.id, creatorId: games.creatorId, status: games.status })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true), inArray(games.status, ["active", "finished"])));
  if (!row || row.status !== "active") return { error: "Гра не йде", status: 404 };
  if (row.creatorId !== userId) return { error: "Лише хост може завершити гру", status: 403 };
  await finishGame(db, row.gameId, winner, true);
  return { ok: true };
}

export async function setPause(db, userId, on) {
  const [row] = await db
    .select({ gameId: games.id, status: games.status, exitAt: gamePlayers.exitAt, exitRemainingMs: gamePlayers.exitRemainingMs })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true), inArray(games.status, ["active", "finished"])));
  if (!row) return { error: "Гра не йде", status: 404 };
  if (row.status === "finished") {
    // після гри пауза особиста: лише зупиняє твій відлік до автовиходу
    const mine = and(eq(gamePlayers.gameId, row.gameId), eq(gamePlayers.userId, userId));
    if (on && row.exitAt) {
      const left = Math.max(0, row.exitAt.getTime() - Date.now());
      await db.update(gamePlayers).set({ paused: true, exitRemainingMs: left }).where(mine);
    } else if (!on && row.exitRemainingMs != null) {
      await db
        .update(gamePlayers)
        .set({ paused: false, exitAt: new Date(Date.now() + row.exitRemainingMs), exitRemainingMs: null })
        .where(mine);
    }
    return { ok: true };
  }
  await db
    .update(gamePlayers)
    .set({ paused: !!on })
    .where(and(eq(gamePlayers.gameId, row.gameId), eq(gamePlayers.userId, userId)));
  await resyncPause(db, row.gameId);
  return { ok: true };
}

// Гравець вийшов із гри, що йде: персонаж вибуває, пауза знімається.
export async function playerLeftGame(db, gameId, userId) {
  const [p] = await db
    .select({ seat: gamePlayers.seat })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.userId, userId)));
  const [g] = await db.select().from(games).where(eq(games.id, gameId));
  await db
    .update(gamePlayers)
    .set({ status: "left", active: false, alive: false, paused: false })
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.userId, userId)));
  if (p?.seat && g) {
    await db.insert(gameEvents).values({
      gameId,
      day: g.day,
      period: PHASE_INFO[g.phase]?.period || "day",
      text: `Гравець ${seatTag(p.seat)} покинув гру.`,
    });
  }
  // якщо вийшов той, хто зараз говорить / має взяти слово — передаємо слово далі
  if (p?.seat && g && ["takefloor", "speech", "lastword_pick", "lastword"].includes(g.phase) && g.phaseData?.order?.[g.phaseData.idx] === p.seat) {
    await db.update(games).set({ phaseEndsAt: new Date() }).where(eq(games.id, gameId));
  }
  await resyncPause(db, gameId);
  // вихід гравця може вирішити гру (наприклад, вийшла вся мафія)
  const w = await winnerIfDead(db, gameId, []);
  if (w) await finishGame(db, gameId, w);
}

// Що бачить конкретний гравець: свої дані, чужі ролі приховані
// (мафія бачить Боса й мафіозі; ролі решти — лише наприкінці гри).
// Що з даних фази можна показувати клієнту (без нічних жертв до ранку й без прапорця кінця гри).
function publicPhaseData(g) {
  const d = g.phaseData;
  if (!d) return null;
  if (g.phase === "prep_morning") return null;
  const { end, ...rest } = d; // eslint-disable-line no-unused-vars
  if (g.phase === "verdict") return { tally: d.tally || [] };
  if (g.phase === "verdict_result") {
    const r = d.vr || {};
    return { tally: d.tally || [], result: { kind: r.kind, seat: r.seat ?? null, viaMayor: !!r.viaMayor } };
  }
  return rest;
}

// Карти, відкриті після успішної перевірки (бачить лише той, хто перевіряв): seat -> роль, яку він бачить.
// Шериф, що знайшов мафію (навіть Боса), бачить «мафію»; Бос, що знайшов шерифа, бачить «шериф».
// Відкриваються зранку після ночі перевірки; після кінця гри справжню роль показує звичайне розкриття.
async function getSeenRoles(db, g, rows, userId) {
  const out = new Map();
  const acts = await db
    .select()
    .from(nightActions)
    .where(and(eq(nightActions.gameId, g.id), eq(nightActions.actorId, userId), inArray(nightActions.kind, ["check", "boss_check"])));
  const roleOf = new Map(rows.map((r) => [r.userId, r]));
  for (const a of acts) {
    const morning = a.night < g.day || g.status === "finished" || !["night", "prep_morning"].includes(g.phase);
    if (!morning) continue;
    const t = roleOf.get(a.targetId);
    if (!t) continue;
    if (a.kind === "check" && (t.role === "boss" || t.role === "mafia")) out.set(t.seat, "mafia");
    if (a.kind === "boss_check" && t.role === "sheriff") out.set(t.seat, "sheriff");
  }
  return out;
}

export async function getGameView(db, gameId, userId) {
  const [g] = await db.select().from(games).where(eq(games.id, gameId));
  const rows = await db
    .select({
      userId: gamePlayers.userId,
      seat: gamePlayers.seat,
      role: gamePlayers.role,
      initialRole: gamePlayers.initialRole,
      status: gamePlayers.status,
      alive: gamePlayers.alive,
      paused: gamePlayers.paused,
      canCheck: gamePlayers.canCheck,
      isMayor: gamePlayers.isMayor,
      deathCause: gamePlayers.deathCause,
      exitAt: gamePlayers.exitAt,
      exitRemainingMs: gamePlayers.exitRemainingMs,
      login: users.login,
      name: users.name,
      isBot: users.isBot,
      lastSeenAt: users.lastSeenAt,
    })
    .from(gamePlayers)
    .innerJoin(users, eq(users.id, gamePlayers.userId))
    .where(and(eq(gamePlayers.gameId, gameId), inArray(gamePlayers.status, ["accepted", "left"])))
    .orderBy(asc(gamePlayers.seat));

  const me = rows.find((r) => r.userId === userId);
  const mafiaTeam = (r) => r.role === "boss" || r.role === "mafia";
  const viewerMafia = me && mafiaTeam(me);

  const players = rows.map((r) => ({
    seat: r.seat,
    login: r.login,
    name: r.name,
    isBot: r.isBot,
    isMe: r.userId === userId,
    alive: r.alive && r.status === "accepted",
    left: r.status === "left",
    paused: r.paused && g.status !== "finished",
    deathCause: r.deathCause ? r.deathCause.split(",") : [],
    offline: !r.isBot && r.status === "accepted" && Date.now() - new Date(r.lastSeenAt).getTime() > OFFLINE_AFTER_MS,
    role:
      g.status === "finished"
        ? r.initialRole ?? r.role // після гри показуємо початкові ролі
        : r.userId === userId || (viewerMafia && mafiaTeam(r))
          ? r.role
          : null,
    promotedBoss: g.status === "finished" && r.initialRole != null && r.role === "boss" && r.initialRole !== "boss",
  }));

  // повішені: хто за них голосував (відомо всім після вироку; пишеться в журнал одночасно)
  const hanged = players.filter((p) => p.deathCause.includes("vote"));
  if (hanged.length) {
    const seatOfId = new Map(rows.map((r) => [r.userId, r.seat]));
    const idOfSeat = new Map(rows.map((r) => [r.seat, r.userId]));
    const allVotes = await db.select().from(votes).where(eq(votes.gameId, gameId));
    for (const h of hanged) {
      const mine = allVotes.filter((v) => v.targetId === idOfSeat.get(h.seat));
      const lastDay = Math.max(0, ...mine.map((v) => v.day)); // страта — у останній день, коли за нього голосували
      h.votedBy = mine.filter((v) => v.day === lastDay).map((v) => seatOfId.get(v.voterId)).filter((s) => s != null).sort((a, b) => a - b);
    }
  }

  // відкриті карти: успішні перевірки шерифа / боса (видно лише тому, хто перевіряв)
  const seen = await getSeenRoles(db, g, rows, userId);
  for (const p of players) if (seen.has(p.seat)) p.seenRole = seen.get(p.seat);

  // нічні вибори: свої + (для мафії) вибори команди
  let night = null;
  if (g.phase === "night" && g.day >= 2 && me) {
    const acts = await db
      .select()
      .from(nightActions)
      .where(and(eq(nightActions.gameId, gameId), eq(nightActions.night, g.day)));
    const seatOf = new Map(rows.map((r) => [r.userId, r.seat]));
    const mine = {};
    for (const a of acts) if (a.actorId === userId) mine[a.kind] = seatOf.get(a.targetId);
    const team = viewerMafia
      ? acts
          .filter((a) => a.actorId !== userId && ["mark", "shot"].includes(a.kind))
          .map((a) => ({
            kind: a.kind,
            fromSeat: seatOf.get(a.actorId),
            targetSeat: seatOf.get(a.targetId),
          }))
      : [];
    const blocked = {};
    for (const kind of ["heal", "protect"]) {
      const [prev] = await db
        .select({ targetId: nightActions.targetId })
        .from(nightActions)
        .where(
          and(
            eq(nightActions.gameId, gameId),
            eq(nightActions.night, g.day - 1),
            eq(nightActions.actorId, userId),
            eq(nightActions.kind, kind)
          )
        );
      blocked[kind] = prev ? seatOf.get(prev.targetId) ?? null : null;
    }
    night = {
      open: me.alive && me.status === "accepted" && g.pausedRemainingMs == null,
      kinds: me.alive && me.status === "accepted" ? allowedKinds(me) : [],
      mine,
      team,
      blocked,
    };
  }

  const events = await db
    .select({
      id: gameEvents.id,
      day: gameEvents.day,
      period: gameEvents.period,
      text: gameEvents.text,
      toUserId: gameEvents.toUserId,
    })
    .from(gameEvents)
    .where(eq(gameEvents.gameId, gameId))
    .orderBy(asc(gameEvents.id));

  const dayInfo = await getDayView(db, g, rows, userId);
  const voting = await getVoteView(db, g, rows, userId);

  return {
    phase: g.phase,
    finished: g.status === "finished",
    winner: g.winner,
    host: g.creatorId === userId && g.status === "active" ? { maniac: !!g.settings?.roles?.maniac } : null,
    day: g.day,
    phaseData: publicPhaseData(g),
    phaseSeconds: phaseSeconds(g),
    phaseEndsAt: g.phaseEndsAt ? g.phaseEndsAt.toISOString() : null,
    serverNow: new Date().toISOString(),
    paused: g.pausedRemainingMs != null,
    remainingMs: g.pausedRemainingMs,
    night,
    exit:
      g.status === "finished" && me
        ? {
            paused: me.paused,
            remainingMs: me.paused ? me.exitRemainingMs : null,
            endsAt: me.exitAt ? me.exitAt.toISOString() : null,
          }
        : null,
    marks: await getMarks(db, g, rows, userId),
    dayInfo,
    voting,
    me: me ? { seat: me.seat, role: me.role, isMayor: me.isMayor, alive: me.alive && me.status === "accepted" } : null,
    players,
    events: events
      .filter((e) => e.toUserId == null || e.toUserId === userId)
      .map((e) => ({ id: e.id, day: e.day, period: e.period, text: e.text, private: e.toUserId != null })),
  };
}
