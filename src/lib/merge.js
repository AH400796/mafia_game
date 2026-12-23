// Обʼєднання двох акаунтів: усе з акаунта `from` переходить до `to`, акаунт `from` видаляється,
// його привʼязка Google переходить до `to`. Приймає db першим аргументом.
import { and, eq, inArray, or } from "drizzle-orm";
import {
  users, games, gamePlayers, gameEvents, nominations, votes, voteLog, nightActions,
} from "../db/schema";

async function run(db, queries) {
  if (typeof db.batch === "function") return db.batch(queries); // Neon: одна транзакція
  for (const q of queries) await q; // тести (pglite)
}

export async function mergeAccounts(db, toId, fromId) {
  if (toId === fromId) return { error: "Це той самий акаунт", status: 400 };
  const [to] = await db.select().from(users).where(eq(users.id, toId));
  const [from] = await db.select().from(users).where(eq(users.id, fromId));
  if (!to || !from) return { error: "Акаунт не знайдено", status: 404 };
  if (!from.googleId) return { error: "Нема що обʼєднувати", status: 400 };

  // не можна, поки хтось із двох у лобі / грі / очікує запрошення
  const busyRows = await db
    .select({ id: gamePlayers.id })
    .from(gamePlayers)
    .where(and(inArray(gamePlayers.userId, [toId, fromId]), eq(gamePlayers.active, true)));
  const lobbies = await db
    .select({ id: games.id })
    .from(games)
    .where(and(inArray(games.creatorId, [toId, fromId]), inArray(games.status, ["lobby", "active"])));
  if (busyRows.length || lobbies.length || to.waitingSince || from.waitingSince) {
    return { error: "Спершу завершіть гру (або вийдіть із лобі) на обох акаунтах і повторіть", status: 409 };
  }

  // ігри, де були обидва акаунти: історію другого в них не переносимо
  const mine = await db.select({ g: gamePlayers.gameId }).from(gamePlayers).where(eq(gamePlayers.userId, toId));
  const theirs = await db.select({ g: gamePlayers.gameId }).from(gamePlayers).where(eq(gamePlayers.userId, fromId));
  const mineSet = new Set(mine.map((r) => r.g));
  const conflict = theirs.map((r) => r.g).filter((g) => mineSet.has(g));

  const q = [];
  if (conflict.length) {
    const inC = (col) => inArray(col, conflict);
    q.push(db.delete(nominations).where(and(inC(nominations.gameId), or(eq(nominations.nominatorId, fromId), eq(nominations.targetId, fromId)))));
    q.push(db.delete(votes).where(and(inC(votes.gameId), or(eq(votes.voterId, fromId), eq(votes.targetId, fromId)))));
    q.push(db.delete(voteLog).where(and(inC(voteLog.gameId), or(eq(voteLog.voterId, fromId), eq(voteLog.targetId, fromId)))));
    q.push(db.delete(nightActions).where(and(inC(nightActions.gameId), or(eq(nightActions.actorId, fromId), eq(nightActions.targetId, fromId)))));
    q.push(db.delete(gameEvents).where(and(inC(gameEvents.gameId), eq(gameEvents.toUserId, fromId))));
    q.push(db.delete(gamePlayers).where(and(inC(gamePlayers.gameId), eq(gamePlayers.userId, fromId))));
  }
  // решту ігор переносимо
  q.push(db.update(gamePlayers).set({ userId: toId }).where(eq(gamePlayers.userId, fromId)));
  q.push(db.update(games).set({ creatorId: toId }).where(eq(games.creatorId, fromId)));
  q.push(db.update(gameEvents).set({ toUserId: toId }).where(eq(gameEvents.toUserId, fromId)));
  q.push(db.update(nominations).set({ nominatorId: toId }).where(eq(nominations.nominatorId, fromId)));
  q.push(db.update(nominations).set({ targetId: toId }).where(eq(nominations.targetId, fromId)));
  q.push(db.update(votes).set({ voterId: toId }).where(eq(votes.voterId, fromId)));
  q.push(db.update(votes).set({ targetId: toId }).where(eq(votes.targetId, fromId)));
  q.push(db.update(voteLog).set({ voterId: toId }).where(eq(voteLog.voterId, fromId)));
  q.push(db.update(voteLog).set({ targetId: toId }).where(eq(voteLog.targetId, fromId)));
  q.push(db.update(nightActions).set({ actorId: toId }).where(eq(nightActions.actorId, fromId)));
  q.push(db.update(nightActions).set({ targetId: toId }).where(eq(nightActions.targetId, fromId)));
  // Google: звільняємо унікальне значення, віддаємо акаунту `to`, видаляємо `from`
  q.push(db.update(users).set({ googleId: null, email: null }).where(eq(users.id, fromId)));
  q.push(db.update(users).set({ googleId: from.googleId, email: from.email }).where(eq(users.id, toId)));
  q.push(db.delete(users).where(eq(users.id, fromId)));
  await run(db, q);
  return { ok: true };
}
