// Голосування на шибениці: відкрите, серед висунутих. Без імпорту з engine.js (щоб не було циклу).
import { and, asc, eq } from "drizzle-orm";
import { games, gamePlayers, gameEvents, nominations, votes, voteLog, nightActions, users } from "../db/schema";
import { fmtSeat, isMafiaRole } from "./gameConfig";

const tag = (n) => `№${fmtSeat(n)}`;

// Номери живих висунутих за день (для початку голосування).
export async function loadNominees(db, g) {
  const noms = await db
    .select({ targetId: nominations.targetId })
    .from(nominations)
    .where(and(eq(nominations.gameId, g.id), eq(nominations.day, g.day)));
  if (!noms.length) return [];
  const rows = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, alive: gamePlayers.alive, status: gamePlayers.status })
    .from(gamePlayers)
    .where(eq(gamePlayers.gameId, g.id));
  const ids = new Set(noms.map((n) => n.targetId));
  return rows
    .filter((r) => ids.has(r.userId) && r.alive && r.status === "accepted")
    .map((r) => r.seat)
    .sort((a, b) => a - b);
}

// Підрахунок голосів наприкінці фази (лише читає базу; запис робить advanceIfDue).
export async function resolveVote(db, g) {
  const nominees = g.phaseData?.nominees || [];
  const rows = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, alive: gamePlayers.alive, status: gamePlayers.status, isMayor: gamePlayers.isMayor })
    .from(gamePlayers)
    .where(eq(gamePlayers.gameId, g.id));
  const seatOf = new Map(rows.map((r) => [r.userId, r.seat]));
  const alive = new Set(rows.filter((r) => r.alive && r.status === "accepted").map((r) => r.userId));
  const vs = (await db.select().from(votes).where(and(eq(votes.gameId, g.id), eq(votes.day, g.day))))
    .filter((v) => alive.has(v.voterId) && nominees.includes(seatOf.get(v.targetId)));

  const by = new Map(nominees.map((s) => [s, []])); // кандидат -> [номери тих, хто голосував]
  for (const v of vs) by.get(seatOf.get(v.targetId)).push(seatOf.get(v.voterId));
  for (const arr of by.values()) arr.sort((a, b) => a - b);

  const events = [];
  const total = vs.length;
  // підрахунок для екрана «Вирок»: лише ті, за кого віддано голоси; більше голосів — вище
  const tally = [...by.entries()]
    .filter(([, arr]) => arr.length)
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .map(([seat, voters]) => ({ seat, voters }));
  if (!total) {
    events.push("Ніхто не проголосував. Ніхто не страчений.");
    return { executed: null, events, tally, kind: "none", seat: null };
  }
  const summary = [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .map(([s, arr]) => `${tag(s)} — ${arr.length}${arr.length ? ` (${arr.map(tag).join(", ")})` : ""}`)
    .join("; ");
  events.push(`Підсумки голосування: ${summary}.`);

  const max = Math.max(...[...by.values()].map((a) => a.length));
  const leaders = [...by.entries()].filter(([, a]) => a.length === max).map(([s]) => s).sort((a, b) => a - b);
  let candidate = null;
  let viaMayor = false;
  if (leaders.length === 1) {
    candidate = leaders[0];
  } else {
    const list = leaders.map(tag).join(", ");
    const mayor = rows.find((r) => r.isMayor && r.alive && r.status === "accepted");
    const mv = mayor ? vs.find((v) => v.voterId === mayor.userId) : null;
    const mt = mv ? seatOf.get(mv.targetId) : null;
    if (mt != null && leaders.includes(mt)) {
      candidate = mt;
      viaMayor = true;
      events.push(`Рівність голосів між ${list}. Вирішальний голос мера віддано за ${tag(mt)}.`);
    } else {
      events.push(`Рівність голосів між ${list}. Ніхто не страчений.`);
      return { executed: null, events, tally, kind: "tie", seat: null };
    }
  }

  // адвокат: захист, обраний минулої ночі (діє навіть якщо адвоката вже немає в живих)
  const cand = rows.find((r) => r.seat === candidate);
  const [prot] = await db
    .select({ targetId: nightActions.targetId })
    .from(nightActions)
    .where(and(eq(nightActions.gameId, g.id), eq(nightActions.night, g.day), eq(nightActions.kind, "protect")));
  if (prot && cand && prot.targetId === cand.userId) {
    events.push(`Гравця ${tag(candidate)} засуджено до шибениці, але його врятував адвокат. Ніхто не страчений.`);
    return { executed: null, events, savedId: cand.userId, tally, kind: "saved", seat: candidate, viaMayor };
  }
  events.push(`Гравця ${tag(candidate)} засуджено до шибениці.`);
  return { executed: candidate, events, tally, kind: "exec", seat: candidate, viaMayor };
}

// Гравець віддає (або знімає, якщо targetSeat = null) голос.
export async function submitVote(db, userId, targetSeat) {
  const [row] = await db
    .select({ gameId: games.id })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true), eq(games.status, "active")));
  if (!row) return { error: "Гра не йде", status: 404 };
  const [g] = await db.select().from(games).where(eq(games.id, row.gameId));
  if (g.phase !== "voting") return { error: "Зараз не голосування", status: 409 };
  if (g.pausedRemainingMs != null) return { error: "Гра на паузі", status: 409 };
  if (g.phaseEndsAt && g.phaseEndsAt.getTime() <= Date.now()) return { error: "Час вийшов", status: 409 };
  const players = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, alive: gamePlayers.alive, status: gamePlayers.status })
    .from(gamePlayers)
    .where(eq(gamePlayers.gameId, g.id));
  const me = players.find((p) => p.userId === userId);
  if (!me || !me.alive || me.status !== "accepted") return { error: "Ви не можете голосувати", status: 403 };

  const where = and(eq(votes.gameId, g.id), eq(votes.day, g.day), eq(votes.voterId, userId));
  const [prev] = await db.select().from(votes).where(where);
  // рядки про голоси йдуть у voteLog і потрапляють у журнал гри лише після вироку (flushVoteLog)
  const rec = (action, tid, text) => ({ gameId: g.id, day: g.day, voterId: userId, targetId: tid, action, text });
  if (targetSeat === "abstain") {
    if (prev && prev.targetId == null) return { ok: true };
    if (prev) await db.update(votes).set({ targetId: null }).where(where);
    else await db.insert(votes).values({ gameId: g.id, day: g.day, voterId: userId, targetId: null });
    await db.insert(voteLog).values(rec("abstain", null, `Гравець ${tag(me.seat)} утримався від голосування.`));
    await syncEarlyEnd(db, g, players);
    return { ok: true };
  }
  if (targetSeat == null) {
    if (prev) {
      await db.delete(votes).where(where);
      await db.insert(voteLog).values(rec("unvote", null, `Гравець ${tag(me.seat)} зняв свій голос.`));
      await syncEarlyEnd(db, g, players);
    }
    return { ok: true };
  }
  if (!(g.phaseData?.nominees || []).includes(targetSeat)) return { error: "Цього гравця не висунуто", status: 400 };
  const target = players.find((p) => p.seat === targetSeat && p.alive && p.status === "accepted");
  if (!target) return { error: "Цього гравця не висунуто", status: 400 };
  if (prev?.targetId === target.userId) return { ok: true };
  const wasAbstain = prev && prev.targetId == null;
  if (prev) await db.update(votes).set({ targetId: target.userId }).where(where);
  else await db.insert(votes).values({ gameId: g.id, day: g.day, voterId: userId, targetId: target.userId });
  const who = target.userId === userId ? "себе" : `гравця ${tag(target.seat)}`;
  await db
    .insert(voteLog)
    .values(rec(prev ? "change" : "cast", target.userId, `Гравець ${tag(me.seat)} ${prev && !wasAbstain ? "змінив голос на" : "проголосував за"} ${who}.`));
  await syncEarlyEnd(db, g, players);
  return { ok: true };
}

// Усі живі визначились (голос або «утримався») → фаза закінчується через 5 с після останнього вибору;
// хтось передумав (зняв рішення) → повертаємо початковий час фази.
const EARLY_MS = 5000;
async function syncEarlyEnd(db, g, players) {
  const alive = players.filter((p) => p.alive && p.status === "accepted").map((p) => p.userId);
  const rows = await db.select({ v: votes.voterId }).from(votes).where(and(eq(votes.gameId, g.id), eq(votes.day, g.day)));
  const decided = new Set(rows.map((r) => r.v));
  const all = alive.length > 0 && alive.every((id) => decided.has(id));
  const data = g.phaseData || {};
  if (all) {
    const fullEnd = data.fullEnd ?? (g.phaseEndsAt ? g.phaseEndsAt.getTime() : Date.now() + EARLY_MS);
    const end = Math.min(fullEnd, Date.now() + EARLY_MS);
    await db.update(games).set({ phaseEndsAt: new Date(end), phaseData: { ...data, fullEnd } }).where(eq(games.id, g.id));
  } else if (data.fullEnd) {
    const { fullEnd, ...rest } = data;
    await db.update(games).set({ phaseEndsAt: new Date(fullEnd), phaseData: rest }).where(eq(games.id, g.id));
  }
}

// Після оголошення вироку: переносимо рядки про голоси цього дня в публічний журнал (у порядку подій).
export async function flushVoteLog(db, g) {
  const rows = await db
    .select({ text: voteLog.text })
    .from(voteLog)
    .where(and(eq(voteLog.gameId, g.id), eq(voteLog.day, g.day)))
    .orderBy(asc(voteLog.id));
  if (!rows.length) return;
  await db.insert(gameEvents).values(rows.map((r) => ({ gameId: g.id, day: g.day, period: "day", text: r.text })));
}

// Дані для клієнта (відкрите голосування: усі бачать, хто за кого).
export async function getVoteView(db, g, rows, userId) {
  if (g.phase !== "voting") return null;
  const nominees = g.phaseData?.nominees || [];
  const vs = await db.select().from(votes).where(and(eq(votes.gameId, g.id), eq(votes.day, g.day)));
  const seatOf = new Map(rows.map((r) => [r.userId, r.seat]));
  const voters = Object.fromEntries(nominees.map((s) => [s, []]));
  let myVote = null;
  let myAbstain = false;
  for (const v of vs) {
    const ts = v.targetId == null ? undefined : seatOf.get(v.targetId);
    if (voters[ts]) voters[ts].push(seatOf.get(v.voterId));
    if (v.voterId === userId) {
      myVote = ts ?? null;
      myAbstain = v.targetId == null;
    }
  }
  for (const s of nominees) voters[s].sort((a, b) => a - b);
  const me = rows.find((r) => r.userId === userId);
  // Закрите голосування (за замовчуванням): хто за кого, до кінця не видно нікому;
  // мафія (мафіозі та бос) бачить лише голоси своїх (мафії та боса).
  const openVoting = !!g.settings?.openVoting;
  const mafiaViewer = !!me && isMafiaRole(me.role);
  const visible = openVoting || mafiaViewer;
  const mafiaSeats = new Set(rows.filter((r) => isMafiaRole(r.role)).map((r) => r.seat));
  const shown = openVoting
    ? voters
    : Object.fromEntries(nominees.map((s) => [s, voters[s].filter((x) => mafiaSeats.has(x))]));
  return {
    open: !!me && me.alive && me.status === "accepted" && g.pausedRemainingMs == null,
    nominees,
    voters: visible ? shown : Object.fromEntries(nominees.map((s) => [s, []])),
    votersVisible: visible,
    openVoting,
    myVote,
    myAbstain,
  };
}

// Боти голосують випадково, із затримкою.
export async function botsVoteAct(db, g) {
  if (g.phase !== "voting" || g.pausedRemainingMs != null) return;
  const nominees = g.phaseData?.nominees || [];
  if (!nominees.length) return;
  const rows = await db
    .select({ userId: gamePlayers.userId, seat: gamePlayers.seat, alive: gamePlayers.alive, status: gamePlayers.status })
    .from(gamePlayers)
    .innerJoin(users, eq(users.id, gamePlayers.userId))
    .where(and(eq(gamePlayers.gameId, g.id), eq(users.isBot, true)));
  const have = new Set(
    (await db.select({ v: votes.voterId }).from(votes).where(and(eq(votes.gameId, g.id), eq(votes.day, g.day)))).map((r) => r.v)
  );
  for (const b of rows) {
    if (!b.alive || b.status !== "accepted" || have.has(b.userId) || Math.random() > 0.3) continue;
    const others = nominees.filter((s) => s !== b.seat); // за себе боти не голосують
    if (!others.length || Math.random() < 0.1) {
      await submitVote(db, b.userId, "abstain");
      continue;
    }
    await submitVote(db, b.userId, others[Math.floor(Math.random() * others.length)]);
  }
}
