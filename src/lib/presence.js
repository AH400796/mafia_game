// Присутність гравців. Кожен запит клієнта (опитування раз на 2,5 с) оновлює lastSeenAt.
// Немає сигналу 2 хв — "не в мережі"; 10 хв — автоматичний вихід (як кнопка "Вихід"),
// але гра, що йде, не покидається (гравець лише позначений сірим).
import { and, eq, inArray, lt, or, isNotNull, sql } from "drizzle-orm";
import { users, games, gamePlayers } from "../db/schema";
import { AUTO_LOGOUT_MS } from "./gameConfig";

// Не частіше ніж раз на 10 с на гравця, щоб не навантажувати базу.
export async function touchUser(db, userId) {
  await db
    .update(users)
    .set({ lastSeenAt: new Date() })
    .where(
      and(eq(users.id, userId), lt(users.lastSeenAt, new Date(Date.now() - 10 * 1000)))
    );
}

// Лінивий "автовихід": викликається під час опитувань будь-якого гравця.
// leaveGame передається ззовні, щоб не було циклічного імпорту з lobby.js.
export async function cleanupStale(db, leaveGame, setWaiting) {
  const cutoff = new Date(Date.now() - AUTO_LOGOUT_MS);
  const stale = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.isBot, false), lt(users.lastSeenAt, cutoff)));
  if (!stale.length) return 0;
  const ids = stale.map((u) => u.id);

  // Хто саме має "хвости": очікування, запрошення, гра в лобі
  const waiting = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), isNotNull(users.waitingSince)));
  const lobbyRows = await db
    .select({ userId: gamePlayers.userId })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(
      and(
        inArray(gamePlayers.userId, ids),
        eq(games.status, "lobby"),
        inArray(gamePlayers.status, ["invited", "accepted"])
      )
    );

  // гра завершена, а гравець так і не вийшов з екрана результатів — звільняємо
  const finishedRows = await db
    .select({ id: gamePlayers.id })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(inArray(gamePlayers.userId, ids), eq(games.status, "finished"), eq(gamePlayers.active, true)));
  for (const r of finishedRows) await db.update(gamePlayers).set({ active: false }).where(eq(gamePlayers.id, r.id));

  for (const w of waiting) await setWaiting(db, w.id, false);
  const lobbyUsers = [...new Set(lobbyRows.map((r) => r.userId))];
  for (const uid of lobbyUsers) {
    // прийняті в лобі: учасник виходить, творець скасовує гру
    await leaveGame(db, uid);
    // неприйняті запрошення просто прибираємо
    await db
      .delete(gamePlayers)
      .where(and(eq(gamePlayers.userId, uid), eq(gamePlayers.status, "invited")));
  }
  return waiting.length + lobbyUsers.length;
}
