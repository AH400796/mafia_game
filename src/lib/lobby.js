// Логіка лобі. Усі функції приймають db першим аргументом (так їх легко тестувати).
import { randomInt } from "node:crypto";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { users, games, gamePlayers, gameEvents, appSettings } from "../db/schema";
import { advanceIfDue, getGameView, initGame, playerLeftGame } from "./engine";
import { botsAct } from "./night";
import { cleanupStale } from "./presence";
import { botsDayAct } from "./day";
import { botsVoteAct } from "./vote";
import { DEFAULT_TIMERS, validateTimers, validateRoles, MAX_PLAYERS, OFFLINE_AFTER_MS, AUTO_LOGOUT_MS } from "./gameConfig";

function isUniqueViolation(e) {
  return (e?.code || e?.cause?.code) === "23505";
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Після кінця гри гравець сам повертається в лобі, коли мине відлік (якщо не на особистій паузі).
export async function autoExitFinished(db, userId) {
  const [row] = await db
    .select({ exitAt: gamePlayers.exitAt, paused: gamePlayers.paused, status: games.status })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true)))
    .limit(1);
  if (row && row.status === "finished" && !row.paused && row.exitAt && row.exitAt.getTime() <= Date.now()) {
    await leaveGame(db, userId);
  }
}

async function getActiveGame(db, userId) {
  const [row] = await db
    .select({ gameId: games.id, status: games.status, creatorId: games.creatorId })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true)))
    .limit(1);
  return row || null;
}

export async function getGameIdOf(db, userId) {
  const g = await getActiveGame(db, userId);
  return g ? g.gameId : null;
}

// Ігри, де лишились самі боти (люди вийшли), закриваємо — боти знову вільні.
async function releaseBotOnlyGames(db) {
  const rows = await db
    .select({ gameId: gamePlayers.gameId, isBot: users.isBot })
    .from(gamePlayers)
    .innerJoin(users, eq(users.id, gamePlayers.userId))
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.active, true), inArray(games.status, ["lobby", "active", "finished"])));
  const hasHuman = new Map();
  for (const r of rows) hasHuman.set(r.gameId, hasHuman.get(r.gameId) || !r.isBot);
  for (const [gameId, human] of hasHuman) {
    if (human) continue;
    await db
      .update(games)
      .set({ status: "cancelled" })
      .where(and(eq(games.id, gameId), ne(games.status, "finished")));
    await db.update(gamePlayers).set({ active: false }).where(eq(gamePlayers.gameId, gameId));
  }
}

// Список гравців для творця: статус кожного щодо цієї гри.
// free | invited | accepted | declined | busy (зайнятий іншою грою)
async function getCandidates(db, gameId, creatorId) {
  const all = await db
    .select({ id: users.id, login: users.login, name: users.name, lastSeenAt: users.lastSeenAt })
    .from(users)
    .where(and(ne(users.id, creatorId), eq(users.isBot, false)));
  const onlineSince = Date.now() - OFFLINE_AFTER_MS;
  const goneBefore = Date.now() - AUTO_LOGOUT_MS; // хто не заходив 10+ хв — у списку не показуємо
  const mine = await db
    .select({ userId: gamePlayers.userId, status: gamePlayers.status })
    .from(gamePlayers)
    .where(eq(gamePlayers.gameId, gameId));
  const busy = await db
    .select({ userId: gamePlayers.userId })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.active, true), ne(gamePlayers.gameId, gameId)));
  const statusOf = new Map(mine.map((r) => [r.userId, r.status]));
  const busySet = new Set(busy.map((r) => r.userId));
  return all
    .filter((u) => statusOf.has(u.id) || new Date(u.lastSeenAt).getTime() >= goneBefore)
    .map(({ lastSeenAt, ...u }) => ({
      ...u,
      status:
        statusOf.get(u.id) ||
        (busySet.has(u.id)
          ? "busy"
          : new Date(lastSeenAt).getTime() < onlineSince
            ? "offline"
            : "free"),
    }))
    .sort((a, b) => a.login.toLowerCase().localeCompare(b.login.toLowerCase()));
}

// Гравці на сайті для лівого стовпця лобі: free (вільний) | waiting (очікує запрошення) | busy (у грі) | offline.
async function getOnlinePlayers(db, userId) {
  const all = await db
    .select({ id: users.id, login: users.login, name: users.name, lastSeenAt: users.lastSeenAt, waitingSince: users.waitingSince })
    .from(users)
    .where(and(ne(users.id, userId), eq(users.isBot, false)));
  const busy = new Set(
    (await db.select({ userId: gamePlayers.userId }).from(gamePlayers).where(eq(gamePlayers.active, true))).map((r) => r.userId)
  );
  const onlineSince = Date.now() - OFFLINE_AFTER_MS;
  const goneBefore = Date.now() - AUTO_LOGOUT_MS;
  return all
    .filter((u) => new Date(u.lastSeenAt).getTime() >= goneBefore)
    .map((u) => ({
      id: u.id,
      login: u.login,
      name: u.name,
      status: busy.has(u.id)
        ? "busy"
        : new Date(u.lastSeenAt).getTime() < onlineSince
          ? "offline"
          : u.waitingSince
            ? "waiting"
            : "free",
    }))
    .sort((a, b) => a.login.toLowerCase().localeCompare(b.login.toLowerCase()));
}

// Стан лобі для одного гравця (його опитує клієнт кожні 2–3 с).
export async function getLobbyState(db, userId) {
  await autoExitFinished(db, userId);
  // автовихід тих, хто зник більш ніж на 10 хв (ліниво, при чужих опитуваннях)
  await cleanupStale(db, leaveGame, setWaiting);
  const [me] = await db
    .select({ waitingSince: users.waitingSince })
    .from(users)
    .where(eq(users.id, userId));

  const mine = await getActiveGame(db, userId);
  if (mine) {
    const [creator] = await db
      .select({ id: users.id, login: users.login, name: users.name })
      .from(users)
      .where(eq(users.id, mine.creatorId));
    const participants = await db
      .select({ id: users.id, login: users.login, name: users.name, seat: gamePlayers.seat })
      .from(gamePlayers)
      .innerJoin(users, eq(users.id, gamePlayers.userId))
      .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.status, "accepted")))
      .orderBy(asc(gamePlayers.createdAt), asc(gamePlayers.id));
    const isCreator = mine.creatorId === userId;
    const game = {
      id: mine.gameId,
      status: mine.status,
      isCreator,
      creator,
      participants,
    };
    if (isCreator && mine.status === "lobby") {
      game.candidates = await getCandidates(db, mine.gameId, userId);
      game.botsEnabled = process.env.ENABLE_BOTS === "true";
    }
    if (mine.status === "finished") {
      game.play = await getGameView(db, mine.gameId, userId);
    }
    if (mine.status === "active") {
      await advanceIfDue(db, mine.gameId);
      const [cur] = await db.select().from(games).where(eq(games.id, mine.gameId));
      if (cur && cur.status === "active") {
        await botsAct(db, cur);
        await botsDayAct(db, cur);
        await botsVoteAct(db, cur);
        await advanceIfDue(db, mine.gameId);
      }
      game.play = await getGameView(db, mine.gameId, userId);
      game.status = cur?.status || mine.status; // гра могла завершитись щойно
    }
    return { waiting: false, invitation: null, game };
  }

  const [inv] = await db
    .select({ gameId: games.id, login: users.login, name: users.name })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .innerJoin(users, eq(users.id, games.creatorId))
    .where(
      and(
        eq(gamePlayers.userId, userId),
        eq(gamePlayers.status, "invited"),
        eq(games.status, "lobby")
      )
    )
    .orderBy(asc(gamePlayers.createdAt), asc(gamePlayers.id))
    .limit(1);

  return {
    waiting: !!me?.waitingSince,
    invitation: inv ? { gameId: inv.gameId, fromLogin: inv.login, fromName: inv.name } : null,
    game: null,
    online: await getOnlinePlayers(db, userId),
  };
}

export async function setWaiting(db, userId, on) {
  if (on && (await getActiveGame(db, userId))) {
    return { error: "Ви вже в грі", status: 409 };
  }
  await db
    .update(users)
    .set({ waitingSince: on ? new Date() : null })
    .where(eq(users.id, userId));
  return { ok: true };
}

export async function createGame(db, userId) {
  if (await getActiveGame(db, userId)) {
    return { error: "Ви вже в грі", status: 409 };
  }
  const [g] = await db.insert(games).values({ creatorId: userId }).returning({ id: games.id });
  try {
    await db
      .insert(gamePlayers)
      .values({ gameId: g.id, userId, status: "accepted", active: true });
  } catch (e) {
    await db.delete(games).where(eq(games.id, g.id));
    if (isUniqueViolation(e)) return { error: "Ви вже в грі", status: 409 };
    throw e;
  }
  await db.update(users).set({ waitingSince: null }).where(eq(users.id, userId));
  return { ok: true, gameId: g.id };
}

export async function respondToInvite(db, userId, gameId, accept) {
  const [inv] = await db
    .select({ id: gamePlayers.id })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(
      and(
        eq(gamePlayers.gameId, gameId),
        eq(gamePlayers.userId, userId),
        eq(gamePlayers.status, "invited"),
        eq(games.status, "lobby")
      )
    );
  if (!inv) return { error: "Запрошення вже недійсне", status: 404 };

  if (!accept) {
    await db.update(gamePlayers).set({ status: "declined" }).where(eq(gamePlayers.id, inv.id));
    return { ok: true };
  }

  try {
    await db
      .update(gamePlayers)
      .set({ status: "accepted", active: true })
      .where(eq(gamePlayers.id, inv.id));
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "Ви вже в іншій грі", status: 409 };
    throw e;
  }
  // інші запрошення цього гравця більше не потрібні
  await db
    .delete(gamePlayers)
    .where(
      and(
        eq(gamePlayers.userId, userId),
        eq(gamePlayers.status, "invited"),
        ne(gamePlayers.gameId, gameId)
      )
    );
  await db.update(users).set({ waitingSince: null }).where(eq(users.id, userId));
  return { ok: true };
}

// Створювач у лобі — скасовує гру; інший учасник у лобі — просто виходить;
// у грі, що йде, гравець позначається як такий, що вийшов.
export async function leaveGame(db, userId) {
  const mine = await getActiveGame(db, userId);
  if (!mine) return { ok: true };

  if (mine.status === "lobby") {
    if (mine.creatorId === userId) {
      await db.update(games).set({ status: "cancelled" }).where(eq(games.id, mine.gameId));
      await db
        .update(gamePlayers)
        .set({ active: false })
        .where(eq(gamePlayers.gameId, mine.gameId));
    } else {
      await db
        .delete(gamePlayers)
        .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.userId, userId)));
    }
    return { ok: true };
  }

  if (mine.status === "finished") {
    // гру завершено: гравець виходить з екрана результатів до лобі
    await db
      .update(gamePlayers)
      .set({ active: false })
      .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.userId, userId)));
    const humans = await db
      .select({ isBot: users.isBot })
      .from(gamePlayers)
      .innerJoin(users, eq(users.id, gamePlayers.userId))
      .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.active, true)));
    if (!humans.some((r) => !r.isBot)) {
      await db.update(gamePlayers).set({ active: false }).where(eq(gamePlayers.gameId, mine.gameId));
    }
    return { ok: true };
  }

  if (mine.status === "active") {
    await playerLeftGame(db, mine.gameId, userId);
    const [after] = await db.select({ status: games.status }).from(games).where(eq(games.id, mine.gameId));
    if (after?.status !== "active") return { ok: true }; // гру щойно завершено — результати побачить сам гравець
    const left = await db
      .select({ isBot: users.isBot })
      .from(gamePlayers)
      .innerJoin(users, eq(users.id, gamePlayers.userId))
      .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.active, true)));
    if (!left.some((r) => !r.isBot)) {
      // людей не лишилось (можливо, самі боти) — гру закрито, боти вільні
      await db.update(games).set({ status: "cancelled" }).where(eq(games.id, mine.gameId));
      await db.update(gamePlayers).set({ active: false }).where(eq(gamePlayers.gameId, mine.gameId));
    }
  }
  return { ok: true };
}

// Запросити гравців у свою гру (лише творець, поки гра в лобі).
export async function inviteToGame(db, creatorId, userIds) {
  const g = await getActiveGame(db, creatorId);
  if (!g || g.creatorId !== creatorId || g.status !== "lobby") {
    return { error: "Гру не знайдено", status: 404 };
  }
  const ids = [...new Set((userIds || []).map(Number).filter(Number.isInteger))].filter(
    (id) => id !== creatorId
  );
  for (const id of ids) {
    const [target] = await db
      .select({ id: users.id, waitingSince: users.waitingSince, lastSeenAt: users.lastSeenAt })
      .from(users)
      .where(eq(users.id, id));
    if (!target) continue;
    if (new Date(target.lastSeenAt).getTime() < Date.now() - OFFLINE_AFTER_MS) continue; // не в мережі
    if (await getActiveGame(db, id)) continue; // уже прийняв або зайнятий

    const [existing] = await db
      .select({ id: gamePlayers.id, status: gamePlayers.status })
      .from(gamePlayers)
      .where(and(eq(gamePlayers.gameId, g.gameId), eq(gamePlayers.userId, id)));
    if (existing) {
      if (existing.status === "declined") {
        await db.update(gamePlayers).set({ status: "invited" }).where(eq(gamePlayers.id, existing.id));
      } else if (existing.status !== "invited") {
        continue;
      }
    } else {
      await db.insert(gamePlayers).values({ gameId: g.gameId, userId: id, status: "invited" });
    }
    // "Прийняти наступне запрошення": гравець уже чекає — приймаємо одразу
    if (target.waitingSince) await respondToInvite(db, id, g.gameId, true);
  }
  return { ok: true };
}

// Тривалості фаз: спільні для всього сайту.
export async function getTimers(db) {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, "timers"));
  return { ...DEFAULT_TIMERS, ...(row?.value || {}) };
}

export async function saveTimers(db, input) {
  const v = validateTimers(input);
  if (v.error) return { error: v.error, status: 400 };
  await db
    .insert(appSettings)
    .values({ key: "timers", value: v.timers })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: v.timers, updatedAt: new Date() } });
  return { timers: v.timers };
}

// Старт гри: роздача випадкових номерів і ролей.
export async function startGame(db, creatorId, rolesInput, opts = {}) {
  const g = await getActiveGame(db, creatorId);
  if (!g || g.creatorId !== creatorId || g.status !== "lobby") {
    return { error: "Гру не знайдено", status: 404 };
  }
  const players = await db
    .select({ id: gamePlayers.id })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, g.gameId), eq(gamePlayers.status, "accepted")));
  const n = players.length;
  const v = validateRoles(rolesInput, n);
  if (v.error) return { error: v.error, status: 400 };

  const roleList = ["boss", "sheriff"];
  for (const [key, count] of Object.entries(v.roles)) {
    for (let i = 0; i < count; i++) roleList.push(key);
  }
  for (let i = 0; i < v.civilians; i++) roleList.push("civilian");

  const roles = shuffle(roleList);
  const seats = shuffle(Array.from({ length: n }, (_, i) => i + 1));
  for (let i = 0; i < n; i++) {
    await db
      .update(gamePlayers)
      .set({ role: roles[i], initialRole: roles[i], seat: seats[i] })
      .where(eq(gamePlayers.id, players[i].id));
  }
  // запрошення без відповіді (і відмови) більше не потрібні
  await db
    .delete(gamePlayers)
    .where(and(eq(gamePlayers.gameId, g.gameId), ne(gamePlayers.status, "accepted")));

  const timers = await getTimers(db);
  await db
    .update(games)
    .set({
      status: "active",
      startedAt: new Date(),
      settings: { timers, openVoting: !!opts.openVoting, announceHeal: !!opts.announceHeal, roles: { boss: 1, sheriff: 1, ...v.roles, civilian: v.civilians } },
    })
    .where(eq(games.id, g.gameId));
  await initGame(db, g.gameId, timers);
  return { ok: true };
}

// Завершені ігри, у яких брав участь гравець (нові зверху).
export async function getHistory(db, userId) {
  const rows = await db
    .select({
      id: games.id,
      startedAt: games.startedAt,
      createdAt: games.createdAt,
      creatorLogin: users.login,
      creatorName: users.name,
      winner: games.winner,
      players: sql`(select count(*)::int from game_players gp where gp.game_id = ${games.id} and gp.status = 'accepted')`,
    })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .innerJoin(users, eq(users.id, games.creatorId))
    .where(and(eq(gamePlayers.userId, userId), eq(games.status, "finished")))
    .orderBy(sql`${games.finishedAt} desc nulls last`, sql`${games.id} desc`);
  return { games: rows };
}

// Повний лог однієї завершеної гри (для учасника): ролі, переможець, усі події, зокрема особисті.
export async function getHistoryGame(db, userId, gameId) {
  const [mine] = await db
    .select({ id: gamePlayers.id })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.userId, userId)));
  const [g] = await db.select().from(games).where(eq(games.id, gameId));
  if (!mine || !g || g.status !== "finished") return { error: "Гру не знайдено", status: 404 };
  const rows = await db
    .select({
      userId: gamePlayers.userId,
      seat: gamePlayers.seat,
      role: gamePlayers.role,
      initialRole: gamePlayers.initialRole,
      alive: gamePlayers.alive,
      status: gamePlayers.status,
      login: users.login,
    })
    .from(gamePlayers)
    .innerJoin(users, eq(users.id, gamePlayers.userId))
    .where(and(eq(gamePlayers.gameId, gameId), inArray(gamePlayers.status, ["accepted", "left"])))
    .orderBy(asc(gamePlayers.seat));
  const seatOf = new Map(rows.map((r) => [r.userId, r.seat]));
  const events = await db.select().from(gameEvents).where(eq(gameEvents.gameId, gameId)).orderBy(asc(gameEvents.id));
  return {
    id: g.id,
    winner: g.winner,
    startedAt: g.startedAt,
    finishedAt: g.finishedAt,
    players: rows.map((r) => ({ seat: r.seat, login: r.login, role: r.initialRole ?? r.role, promotedBoss: r.initialRole != null && r.role === "boss" && r.initialRole !== "boss", alive: r.alive && r.status === "accepted", left: r.status === "left" })),
    events: events.map((e) => ({
      id: e.id,
      day: e.day,
      period: e.period,
      text: e.text,
      toSeat: e.toUserId != null ? seatOf.get(e.toUserId) ?? null : null,
      private: e.toUserId != null,
    })),
  };
}

// ---- Тестові боти (лише коли ENABLE_BOTS=true) ----

export async function addBots(db, creatorId, count) {
  const g = await getActiveGame(db, creatorId);
  if (!g || g.creatorId !== creatorId || g.status !== "lobby") {
    return { error: "Гру не знайдено", status: 404 };
  }
  const inGame = await db
    .select({ id: gamePlayers.userId })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, g.gameId), eq(gamePlayers.status, "accepted")));
  const room = MAX_PLAYERS - inGame.length;
  const want = Math.min(Math.max(0, Math.floor(Number(count) || 0)), room);
  if (want <= 0) return { error: "Немає місця для ботів", status: 400 };

  await releaseBotOnlyGames(db);
  // створюємо потрібну кількість ботів (BOT_01, BOT_02, ...), якщо їх ще немає
  const existing = await db.select().from(users).where(eq(users.isBot, true));
  const byLogin = new Map(existing.map((b) => [b.login, b]));
  let added = 0;
  for (let i = 1; i <= MAX_PLAYERS && added < want; i++) {
    const login = `BOT_${String(i).padStart(2, "0")}`;
    let bot = byLogin.get(login);
    if (!bot) {
      [bot] = await db
        .insert(users)
        .values({ login, loginLower: login.toLowerCase(), name: `Бот ${i}`, passwordHash: "!", isBot: true })
        .onConflictDoNothing()
        .returning();
      if (!bot) continue;
    }
    if (await getActiveGame(db, bot.id)) continue; // уже в цій або іншій грі
    try {
      await db
        .insert(gamePlayers)
        .values({ gameId: g.gameId, userId: bot.id, status: "accepted", active: true })
        .onConflictDoNothing();
      added++;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  if (added === 0) return { error: "Немає вільних ботів", status: 409 };
  return { ok: true, added };
}

export async function removeBots(db, creatorId) {
  const g = await getActiveGame(db, creatorId);
  if (!g || g.creatorId !== creatorId || g.status !== "lobby") {
    return { error: "Гру не знайдено", status: 404 };
  }
  const bots = await db.select({ id: users.id }).from(users).where(eq(users.isBot, true));
  for (const b of bots) {
    await db
      .delete(gamePlayers)
      .where(and(eq(gamePlayers.gameId, g.gameId), eq(gamePlayers.userId, b.id)));
  }
  return { ok: true };
}
