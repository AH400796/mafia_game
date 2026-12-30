// Умови перемоги, завершення гри, підсумок ночей. Без імпорту з engine.js (щоб не було циклу).
import { and, asc, eq } from "drizzle-orm";
import { games, gamePlayers, gameEvents, nightActions } from "../db/schema";
import { ACTION_KINDS, ROLE_NAMES, WINNER_TEXT, FINISH_EXIT_MS, fmtSeat } from "./gameConfig";

const tag = (n) => `№${fmtSeat(n)}`;
// Дієслова для підсумку ночей
const NIGHT_VERB = {
  shot: "обрав жертвою",
  mark: "позначив ціль",
  knife: "обрав жертвою",
  heal: "лікував",
  check: "перевірив",
  boss_check: "перевірив",
  protect: "захищав",
};
const ROLE_GROUPS = [
  { label: "Мафія", keys: ["boss", "mafia"] },
  { label: "Маніяк", keys: ["maniac"] },
  { label: "Шериф", keys: ["sheriff"] },
  { label: "Лікар", keys: ["doctor"] },
  { label: "Адвокат", keys: ["lawyer"] },
  { label: "Мер", keys: ["mayor"] },
  { label: "Мирні", keys: ["civilian"] },
];
const isMafia = (r) => r === "boss" || r === "mafia";

// players: [{ role, alive }] — лише учасники гри. Повертає mafia | civilians | maniac | draw | null (гра триває).
export function evaluateWinner(players) {
  const alive = players.filter((p) => p.alive);
  const mafia = alive.filter((p) => isMafia(p.role)).length;
  const maniac = alive.filter((p) => p.role === "maniac").length;
  const rest = alive.length - mafia; // усі не-мафія, маніяк теж рахується як "решта"
  if (alive.length === 0) return "draw";
  if (mafia === 0) return rest === maniac ? "maniac" : "civilians"; // маніяк сам = суперперемога; інакше мирні (з маніяком, якщо живий)
  // Живий маніяк може вночі порушити рівновагу, тож за рівності мафія ще не виграла: потрібна строга перевага.
  if (maniac > 0 ? mafia > rest : mafia >= rest) return "mafia";
  return null;
}


// Хто виграє зараз, якщо додатково вибувають seats (передбачувана загибель).
export async function winnerIfDead(db, gameId, deadSeats = []) {
  const rows = await db
    .select({ role: gamePlayers.role, alive: gamePlayers.alive, seat: gamePlayers.seat, status: gamePlayers.status })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.status, "accepted")));
  return evaluateWinner(rows.map((r) => ({ role: r.role, alive: r.alive && !deadSeats.includes(r.seat) })));
}

// Завершення гри: статус, переможець, підсумок ночей у лозі. Повторний виклик нічого не робить.
export async function finishGame(db, gameId, winner, early = false) {
  const done = await db
    .update(games)
    .set({ status: "finished", winner, phase: "finished", phaseEndsAt: null, pausedRemainingMs: null, phaseData: null, finishedAt: new Date() })
    .where(and(eq(games.id, gameId), eq(games.status, "active")))
    .returning({ day: games.day });
  if (!done.length) return false;
  const day = done[0].day;
  await db
    .update(gamePlayers)
    .set({ paused: false, exitRemainingMs: null, exitAt: new Date(Date.now() + FINISH_EXIT_MS) })
    .where(eq(gamePlayers.gameId, gameId));

  const players = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, role: gamePlayers.role, initialRole: gamePlayers.initialRole })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.status, "accepted")));
  const byId = new Map(players.map((p) => [p.userId, p]));
  const acts = await db
    .select()
    .from(nightActions)
    .where(eq(nightActions.gameId, gameId))
    .orderBy(asc(nightActions.night), asc(nightActions.id));
  const nights = new Map();
  for (const a of acts) {
    const actor = byId.get(a.actorId);
    const target = byId.get(a.targetId);
    if (!actor || !target) continue;
    const actorRole = a.kind === "shot" || a.kind === "boss_check" ? "boss" : actor.initialRole ?? actor.role;
    const line = `${ROLE_NAMES[actorRole]} ${tag(actor.seat)} — ${NIGHT_VERB[a.kind] || ACTION_KINDS[a.kind].label.toLowerCase()} ${tag(target.seat)}`;
    nights.set(a.night, [...(nights.get(a.night) || []), line]);
  }
  const mk = (text) => ({ gameId, day, period: "day", text });
  const rows = [mk(`${early ? "Гра достроково завершена хостом." : "Гру завершено."} ${WINNER_TEXT[winner] || ""}`.trim())];
  if (nights.size) {
    rows.push(mk("— ПІДСУМОК НОЧЕЙ —"));
    for (const [n, lines] of nights) rows.push(mk(`Ніч ${n}: ${lines.join("; ")}.`));
  }
  rows.push(mk("— РОЛІ ГРАВЦІВ —"));
  const sorted = [...players].sort((x, y) => x.seat - y.seat);
  const groups = ROLE_GROUPS.map((g) => ({
    label: g.label,
    list: sorted.filter((p) => g.keys.includes(p.initialRole ?? p.role)),
  })).filter((g) => g.list.length);
  groups.forEach((g, gi) => {
    const seats = g.list
      .map((p) => {
        const init = p.initialRole ?? p.role;
        const note = init === "boss" ? "(Бос)" : p.role === "boss" && init !== "boss" ? "(згодом Бос)" : "";
        return `${tag(p.seat)}${note}`;
      })
      .join(", ");
    rows.push(mk(`${g.label} - ${seats}${gi === groups.length - 1 ? "." : ";"}`));
  });
  await db.insert(gameEvents).values(rows);
  return true;
}
