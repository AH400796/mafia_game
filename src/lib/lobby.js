// Логіка лобі. Усі функції приймають db першим аргументом (так їх легко тестувати).
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { users, games, gamePlayers } from "../db/schema";

function isUniqueViolation(e) {
  return (e?.code || e?.cause?.code) === "23505";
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

// Стан лобі для одного гравця (його опитує клієнт кожні 2–3 с).
export async function getLobbyState(db, userId) {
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
      .select({ id: users.id, login: users.login, name: users.name })
      .from(gamePlayers)
      .innerJoin(users, eq(users.id, gamePlayers.userId))
      .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.status, "accepted")))
      .orderBy(asc(gamePlayers.createdAt), asc(gamePlayers.id));
    return {
      waiting: false,
      invitation: null,
      game: {
        id: mine.gameId,
        status: mine.status,
        isCreator: mine.creatorId === userId,
        creator,
        participants,
      },
    };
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

// Створювач — скасовує гру; інший учасник у лобі — просто виходить.
export async function leaveGame(db, userId) {
  const mine = await getActiveGame(db, userId);
  if (!mine) return { ok: true };

  if (mine.creatorId === userId) {
    await db.update(games).set({ status: "cancelled" }).where(eq(games.id, mine.gameId));
    await db.update(gamePlayers).set({ active: false }).where(eq(gamePlayers.gameId, mine.gameId));
    return { ok: true };
  }
  if (mine.status === "lobby") {
    await db
      .delete(gamePlayers)
      .where(and(eq(gamePlayers.gameId, mine.gameId), eq(gamePlayers.userId, userId)));
    return { ok: true };
  }
  return { error: "Вихід із гри, що вже йде, буде додано пізніше", status: 409 };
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
      players: sql`(select count(*)::int from game_players gp where gp.game_id = ${games.id} and gp.status = 'accepted')`,
    })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .innerJoin(users, eq(users.id, games.creatorId))
    .where(and(eq(gamePlayers.userId, userId), eq(games.status, "finished")))
    .orderBy(sql`${games.finishedAt} desc nulls last`, sql`${games.id} desc`);
  return { games: rows };
}
