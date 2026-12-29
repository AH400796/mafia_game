// День: «взяти слово», промова, висування кандидатур.
// Тут немає імпорту з engine.js (щоб не було циклу): після дії маршрут сам викликає advanceIfDue.
import { and, eq } from "drizzle-orm";
import { games, gamePlayers, gameEvents, nominations, users } from "../db/schema";
import { OFFLINE_AFTER_MS } from "./gameConfig";
import { fmtSeat } from "./gameConfig";

const seatTag = (n) => `№${fmtSeat(n)}`;

async function loadCtx(db, userId) {
  const [row] = await db
    .select({ gameId: games.id })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true), eq(games.status, "active")));
  if (!row) return null;
  const [g] = await db.select().from(games).where(eq(games.id, row.gameId));
  const players = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, alive: gamePlayers.alive, status: gamePlayers.status })
    .from(gamePlayers)
    .where(eq(gamePlayers.gameId, g.id));
  return { g, players, me: players.find((p) => p.userId === userId) };
}

const BOT_THINK_MS = 4000;
const SPEAKER_PHASES = ["takefloor", "speech", "lastword_pick", "lastword"];
const speakerSeat = (g) =>
  SPEAKER_PHASES.includes(g.phase) && g.phaseData?.order
    ? g.phaseData.order[g.phaseData.idx]
    : null;

// kind: take_floor | end_speech | nominate (targetSeat: номер або null = скасувати)
export async function submitDay(db, userId, kind, targetSeat) {
  const ctx = await loadCtx(db, userId);
  if (!ctx) return { error: "Гра не йде", status: 404 };
  const { g, players, me } = ctx;
  if (g.pausedRemainingMs != null) return { error: "Гра на паузі", status: 409 };
  const lastPhase = g.phase === "lastword_pick" || g.phase === "lastword";
  // останнє слово мають право брати й загиблі — решта дій лише для живих
  if (!me || (!me.alive && !lastPhase) || me.status !== "accepted") return { error: "Ви не в грі", status: 403 };
  const speaker = speakerSeat(g);
  if (speaker == null || speaker !== me.seat) return { error: "Зараз не ваша черга", status: 409 };
  const now = new Date();
  if (g.phaseEndsAt && g.phaseEndsAt.getTime() <= now.getTime()) {
    return { error: "Час вийшов", status: 409 };
  }
  const ev = (text) => ({ gameId: g.id, day: g.day, period: "day", text });

  if (kind === "take_floor") {
    if (g.phase !== "takefloor") return { error: "Слово вже взято", status: 409 };
    const timers = g.settings.timers;
    const done = await db
      .update(games)
      .set({ phase: "speech", phaseEndsAt: new Date(now.getTime() + timers.speech * 1000) })
      .where(and(eq(games.id, g.id), eq(games.phase, "takefloor"), eq(games.phaseEndsAt, g.phaseEndsAt)))
      .returning({ id: games.id });
    if (!done.length) return { error: "Час вийшов", status: 409 };
    await db.insert(gameEvents).values(ev(`Гравець ${seatTag(me.seat)} узяв слово.`));
    return { ok: true };
  }

  if (kind === "refuse_floor") {
    if (g.phase !== "takefloor") return { error: "Зараз не можна відмовитись", status: 409 };
    await db
      .update(games)
      .set({ phaseEndsAt: now })
      .where(and(eq(games.id, g.id), eq(games.phase, "takefloor"), eq(games.phaseEndsAt, g.phaseEndsAt)));
    await db.insert(gameEvents).values(ev(`Гравець ${seatTag(me.seat)} відмовився від слова.`));
    return { ok: true };
  }

  if (kind === "take_last") {
    if (g.phase !== "lastword_pick") return { error: "Слово вже взято", status: 409 };
    const done = await db
      .update(games)
      .set({ phase: "lastword", phaseEndsAt: new Date(now.getTime() + g.settings.timers.lastWord * 1000) })
      .where(and(eq(games.id, g.id), eq(games.phase, "lastword_pick"), eq(games.phaseEndsAt, g.phaseEndsAt)))
      .returning({ id: games.id });
    if (!done.length) return { error: "Час вийшов", status: 409 };
    await db.insert(gameEvents).values(ev(`Гравець ${seatTag(me.seat)} бере останнє слово.`));
    return { ok: true };
  }

  if (kind === "refuse_last") {
    if (g.phase !== "lastword_pick") return { error: "Зараз не можна відмовитись", status: 409 };
    // час фази = зараз: перехід виконає advanceIfDue (запис «відмовився» додасть сам перехід)
    await db
      .update(games)
      .set({ phaseEndsAt: now })
      .where(and(eq(games.id, g.id), eq(games.phase, "lastword_pick"), eq(games.phaseEndsAt, g.phaseEndsAt)));
    return { ok: true };
  }

  if (kind === "end_speech" && g.phase === "lastword") {
    await db
      .update(games)
      .set({ phaseEndsAt: now })
      .where(and(eq(games.id, g.id), eq(games.phase, "lastword"), eq(games.phaseEndsAt, g.phaseEndsAt)));
    return { ok: true };
  }

  if (g.phase !== "speech") return { error: "Спершу візьміть слово", status: 409 };

  if (kind === "end_speech") {
    // завершуємо достроково: час фази = зараз, перехід виконає advanceIfDue
    await db
      .update(games)
      .set({ phaseEndsAt: now })
      .where(and(eq(games.id, g.id), eq(games.phase, "speech"), eq(games.phaseEndsAt, g.phaseEndsAt)));
    return { ok: true };
  }

  if (kind === "nominate") {
    const [prev] = await db
      .select()
      .from(nominations)
      .where(and(eq(nominations.gameId, g.id), eq(nominations.day, g.day), eq(nominations.nominatorId, userId)));
    if (targetSeat == null) {
      if (prev) {
        await db.delete(nominations).where(eq(nominations.id, prev.id));
        await db.insert(gameEvents).values(ev(`Гравець ${seatTag(me.seat)} зняв своє висування.`));
      }
      return { ok: true };
    }
    const target = players.find((p) => p.seat === targetSeat && p.alive && p.status === "accepted");
    if (!target) return { error: "Цього гравця висунути не можна", status: 400 };
    if (prev?.targetId === target.userId) return { ok: true };
    if (prev) {
      await db.update(nominations).set({ targetId: target.userId }).where(eq(nominations.id, prev.id));
    } else {
      await db.insert(nominations).values({ gameId: g.id, day: g.day, nominatorId: userId, targetId: target.userId });
    }
    const who = target.userId === userId ? "себе" : `гравця ${seatTag(target.seat)}`;
    await db.insert(gameEvents).values(ev(`Гравець ${seatTag(me.seat)} ${prev ? "змінив висування на" : "висунув"} ${who}.`));
    return { ok: true };
  }
  return { error: "Невідома дія", status: 400 };
}

// Дані для клієнта: хто що може зараз і хто висунутий.
export async function getDayView(db, g, rows, userId) {
  if (g.day < 2) return null;
  const noms = await db
    .select({ nominatorId: nominations.nominatorId, targetId: nominations.targetId })
    .from(nominations)
    .where(and(eq(nominations.gameId, g.id), eq(nominations.day, g.day)));
  const seatOf = new Map(rows.map((r) => [r.userId, r.seat]));
  const me = rows.find((r) => r.userId === userId);
  const speaker = speakerSeat(g);
  const lastPhase = g.phase === "lastword_pick" || g.phase === "lastword";
  const mine = me && (me.alive || lastPhase) && me.status === "accepted" && g.pausedRemainingMs == null && speaker === me.seat;
  const myNom = noms.find((n) => n.nominatorId === userId);
  return {
    speaker,
    canTake: !!mine && g.phase === "takefloor",
    canRefuse: !!mine && g.phase === "takefloor",
    canTakeLast: !!mine && g.phase === "lastword_pick",
    canEndLast: !!mine && g.phase === "lastword",
    canEnd: !!mine && g.phase === "speech",
    canNominate: !!mine && g.phase === "speech",
    // кого щойно висунув той, хто зараз говорить (це бачать усі)
    speakerNomination: (() => {
      if (speaker == null || g.phase !== "speech") return null;
      const n = noms.find((x) => seatOf.get(x.nominatorId) === speaker);
      return n ? seatOf.get(n.targetId) ?? null : null;
    })(),
    myNomination: myNom ? seatOf.get(myNom.targetId) ?? null : null,
    nominees: [...new Set(noms.map((n) => seatOf.get(n.targetId)).filter((s) => s != null))].sort((a, b) => a - b),
    spoke: g.phaseData?.spoke || [],
    skipped: g.phaseData?.skipped || [],
  };
}

// Боти й гравці без зв'язку: беруть слово або відмовляються, висувають, іноді завершують промову раніше.
export async function botsDayAct(db, g) {
  if (g.pausedRemainingMs != null) return;
  const speaker = speakerSeat(g);
  if (speaker == null) return;
  // боти «думають»: діють не раніше ніж через ~4 с після початку фази, щоб озвучка й екран подій встигли прозвучати
  const tm = g.settings?.timers;
  const total = { takefloor: tm?.takeFloor, lastword_pick: tm?.takeFloor, speech: tm?.speech, lastword: tm?.lastWord }[g.phase];
  if (total && g.phaseEndsAt && Date.now() - (new Date(g.phaseEndsAt).getTime() - total * 1000) < BOT_THINK_MS) return;
  const rows = await db
    .select({
      userId: gamePlayers.userId,
      seat: gamePlayers.seat,
      alive: gamePlayers.alive,
      status: gamePlayers.status,
      isBot: users.isBot,
      lastSeenAt: users.lastSeenAt,
    })
    .from(gamePlayers)
    .innerJoin(users, eq(users.id, gamePlayers.userId))
    .where(eq(gamePlayers.gameId, g.id));
  const who = rows.find((r) => r.seat === speaker);
  if (!who) return;
  const offline = !who.isBot && (!who.lastSeenAt || Date.now() - new Date(who.lastSeenAt).getTime() > OFFLINE_AFTER_MS);
  if (!who.isBot && !offline) return;
  const bot = who;
  if (g.phase === "takefloor") {
    if (offline) await submitDay(db, bot.userId, "refuse_floor");
    else if (Math.random() < 0.5) await submitDay(db, bot.userId, "take_floor");
    else if (Math.random() < 0.3) await submitDay(db, bot.userId, "refuse_floor");
  } else if (g.phase === "lastword_pick") {
    if (offline) await submitDay(db, bot.userId, "refuse_last");
    else if (Math.random() < 0.6) await submitDay(db, bot.userId, "take_last");
    else await submitDay(db, bot.userId, "refuse_last");
  } else if (g.phase === "lastword") {
    if (Math.random() < 0.2) await submitDay(db, bot.userId, "end_speech");
  } else if (g.phase === "speech") {
    const alive = rows.filter((r) => r.alive && r.status === "accepted" && r.userId !== bot.userId); // себе боти не висувають
    if (alive.length && Math.random() < 0.25) {
      const t = alive[Math.floor(Math.random() * alive.length)];
      await submitDay(db, bot.userId, "nominate", t.seat);
    }
    if (Math.random() < 0.12) await submitDay(db, bot.userId, "end_speech");
  }
}
