// Статуси на іконках гравців: історія власних дій (вдалі — жовті, невдалі — сірі).
// Публічні статуси (хто чим убитий) — це players[].deathCause, тут їх немає.
import { eq } from "drizzle-orm";
import { nightActions } from "../db/schema";
import { isMafiaRole } from "./gameConfig";

// Повертає [{ seat, kind, ok }] — лише те, що має бачити саме цей гравець:
// свої дії; мафія — ще й постріли/перевірки Боса всієї команди.
export async function getMarks(db, g, rows, userId) {
  const me = rows.find((r) => r.userId === userId);
  if (!me) return [];
  const mafiaViewer = isMafiaRole(me.role);
  const teamIds = new Set(rows.filter((r) => isMafiaRole(r.role)).map((r) => r.userId));
  const seatOf = new Map(rows.map((r) => [r.userId, r.seat]));

  const acts = await db.select().from(nightActions).where(eq(nightActions.gameId, g.id));
  const roleOfId = new Map(rows.map((r) => [r.userId, r.role]));
  const hits = new Set(); // перевірка знайшла те, що шукали (шериф — мафію, бос — шерифа)
  const best = new Map(); // "seat:kind" -> ok (вдала перемагає невдалу)
  for (const a of acts) {
    if (a.kind === "mark") continue; // приціл — тимчасовий, не історія
    const mine = a.actorId === userId;
    const team = mafiaViewer && teamIds.has(a.actorId) && a.kind === "shot"; // перевірки Боса — лише його
    if (!mine && !team) continue;
    // ніч розв'язана: раніші ночі, або поточна, коли вона вже минула
    const resolved = a.night < g.day || (a.night === g.day && g.phase !== "prep_night" && g.phase !== "night");
    // лікар/адвокат одразу бачать свого «клієнта» (ще до результату) — вибір показуємо як вдалий, поки не розв'язано
    if (mine && (a.kind === "heal" || a.kind === "protect") && a.result == null && (!resolved || (a.kind === "protect" && g.day === a.night))) {
      const seat = seatOf.get(a.targetId);
      if (seat != null) best.set(`${seat}:${a.kind}`, true);
      continue;
    }
    if (!resolved) continue;
    // захист адвоката розв'язується на голосуванні; якщо результату нема, а день минув — не врятував
    let result = a.result;
    if (result == null && a.kind === "protect" && g.day > a.night) result = "fail";
    if (result == null) continue;
    const ok = result === "ok";
    // вдалий постріл/ніж = загибель, її вже показує публічний статус
    if (ok && (a.kind === "shot" || a.kind === "knife")) continue;
    const seat = seatOf.get(a.targetId);
    if (seat == null) continue;
    const key = `${seat}:${a.kind}`;
    best.set(key, best.get(key) || ok);
    const tr = roleOfId.get(a.targetId);
    if ((a.kind === "check" && isMafiaRole(tr)) || (a.kind === "boss_check" && tr === "sheriff")) hits.add(key);
  }
  return [...best.entries()].map(([key, ok]) => {
    const [seat, kind] = key.split(":");
    return hits.has(key) ? { seat: Number(seat), kind, ok, hit: true } : { seat: Number(seat), kind, ok };
  });
}
