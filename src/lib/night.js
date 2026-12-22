// Нічні дії ролей і розв'язання ночі.
import { and, eq, inArray, lt } from "drizzle-orm";
import { games, gamePlayers, gameEvents, nightActions, users } from "../db/schema";
import { ACTION_KINDS, ROLE_ACTIONS, isMafiaRole, fmtSeat } from "./gameConfig";

const tag = (n) => `№${fmtSeat(n)}`;

async function alivePlayers(db, gameId) {
  return db
    .select({
      userId: gamePlayers.userId,
      seat: gamePlayers.seat,
      role: gamePlayers.role,
      canCheck: gamePlayers.canCheck,
    })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.status, "accepted"), eq(gamePlayers.alive, true)));
}

// Які дії доступні гравцю зараз (з урахуванням ролі й права Боса перевіряти).
export function allowedKinds(player) {
  const kinds = ROLE_ACTIONS[player.role] || [];
  return kinds.filter((k) => k !== "boss_check" || player.canCheck);
}

async function previousTarget(db, gameId, night, actorId, kind) {
  const [row] = await db
    .select({ targetId: nightActions.targetId })
    .from(nightActions)
    .where(
      and(
        eq(nightActions.gameId, gameId),
        eq(nightActions.night, night - 1),
        eq(nightActions.actorId, actorId),
        eq(nightActions.kind, kind)
      )
    );
  return row?.targetId ?? null;
}

// Гравець обирає (або скасовує, якщо targetSeat = null) ціль нічної дії.
export async function submitAction(db, userId, kind, targetSeat) {
  const [g] = await db
    .select({ id: games.id, phase: games.phase, day: games.day, paused: games.pausedRemainingMs })
    .from(gamePlayers)
    .innerJoin(games, eq(games.id, gamePlayers.gameId))
    .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.active, true), eq(games.status, "active")));
  if (!g) return { error: "Гра не йде", status: 404 };
  if (g.phase !== "night" || g.day < 2) return { error: "Зараз не час для нічних дій", status: 409 };
  if (g.paused != null) return { error: "Гра на паузі", status: 409 };

  const players = await alivePlayers(db, g.id);
  const me = players.find((p) => p.userId === userId);
  if (!me) return { error: "Ви вибули з гри", status: 403 };
  if (!allowedKinds(me).includes(kind)) return { error: "Ця дія вам недоступна", status: 403 };
  const meta = ACTION_KINDS[kind];

  const where = and(
    eq(nightActions.gameId, g.id),
    eq(nightActions.night, g.day),
    eq(nightActions.actorId, userId),
    eq(nightActions.kind, kind)
  );

  if (targetSeat == null) {
    await db.delete(nightActions).where(where);
    if (kind === "mark") await teamEvent(db, g, `Мафіозі ${tag(me.seat)} зняв позначку.`);
    return { ok: true };
  }

  const target = players.find((p) => p.seat === Number(targetSeat));
  if (!target) return { error: "Ціль недоступна", status: 400 };
  if (!meta.self && target.userId === userId) return { error: "Себе обрати не можна", status: 400 };
  if (meta.noRepeat) {
    const prev = await previousTarget(db, g.id, g.day, userId, kind);
    if (prev === target.userId) return { error: "Не можна обрати того самого двічі поспіль", status: 400 };
  }

  if (kind === "check" || kind === "boss_check") {
    // вже перевіреного раніше перевіряти безглуздо
    const old = await db
      .select({ id: nightActions.id })
      .from(nightActions)
      .where(
        and(
          eq(nightActions.gameId, g.id),
          eq(nightActions.actorId, userId),
          eq(nightActions.kind, kind),
          eq(nightActions.targetId, target.userId),
          lt(nightActions.night, g.day)
        )
      );
    if (old.length) return { error: "Цього гравця ви вже перевіряли", status: 400 };
  }

  await db
    .insert(nightActions)
    .values({ gameId: g.id, night: g.day, actorId: userId, kind, targetId: target.userId })
    .onConflictDoUpdate({
      target: [nightActions.gameId, nightActions.night, nightActions.actorId, nightActions.kind],
      set: { targetId: target.userId },
    });
  if (kind === "mark") await teamEvent(db, g, `Мафіозі ${tag(me.seat)} позначив ціль ${tag(target.seat)}.`);
  return { ok: true };
}

// Приватний запис для всієї команди мафії.
async function teamEvent(db, g, text) {
  const team = await db
    .select({ userId: gamePlayers.userId, role: gamePlayers.role })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, g.id), eq(gamePlayers.status, "accepted")));
  const rows = team
    .filter((p) => isMafiaRole(p.role))
    .map((p) => ({ gameId: g.id, day: g.day, period: "night", text, toUserId: p.userId }));
  if (rows.length) await db.insert(gameEvents).values(rows);
}

// Розв'язання ночі (без змін у базі): хто загине і які приватні повідомлення отримають гравці.
export async function resolveNight(db, g) {
  if (g.day < 2) return { deaths: [], causes: [], saves: [], privateEvents: [], results: [] };
  const players = await alivePlayers(db, g.id);
  const bySeatId = new Map(players.map((p) => [p.userId, p]));
  const acts = await db
    .select()
    .from(nightActions)
    .where(and(eq(nightActions.gameId, g.id), eq(nightActions.night, g.day)));
  const one = (kind) => acts.find((a) => a.kind === kind);

  const shot = one("shot")?.targetId ?? null;
  const knifeAct = one("knife");
  const heal = one("heal")?.targetId ?? null;

  const victims = new Set();
  const causeOf = new Map(); // userId -> ["mafia"|"maniac"]
  const addVictim = (id, by) => {
    victims.add(id);
    causeOf.set(id, [...(causeOf.get(id) || []), by]);
  };
  const privateEvents = [];
  const saved = []; // спроби вбивства, що зірвалися через лікаря

  if (shot != null) {
    if (shot !== heal) addVictim(shot, "mafia");
    else saved.push({ by: "mafia", target: shot });
  }

  if (knifeAct) {
    const maniacId = knifeAct.actorId;
    const maniacLostDuel = shot === maniacId && heal !== maniacId; // постріл мафії скасовує удар маніяка
    if (!maniacLostDuel) {
      if (knifeAct.targetId !== heal) addVictim(knifeAct.targetId, "maniac");
      else saved.push({ by: "maniac", target: knifeAct.targetId, actor: maniacId });
    }
  }

  // особисті повідомлення про зірвані напади (публічно про порятунок не оголошуємо)
  const healAct = one("heal");
  for (const s of saved) {
    const t = bySeatId.get(s.target);
    if (!t) continue;
    if (healAct) privateEvents.push({ toUserId: healAct.actorId, text: `Ваш пацієнт ${tag(t.seat)} врятований від нападу.` });
    if (s.by === "mafia") {
      for (const p of players.filter((x) => isMafiaRole(x.role))) {
        privateEvents.push({ toUserId: p.userId, text: `Постріл у гравця ${tag(t.seat)} не вдався: ціль вижила.` });
      }
    } else {
      privateEvents.push({ toUserId: s.actor, text: `Удар по гравцю ${tag(t.seat)} не вдався: ціль вижила.` });
    }
  }
  const check = one("check");
  if (check) {
    const t = bySeatId.get(check.targetId);
    if (t) {
      privateEvents.push({
        toUserId: check.actorId,
        text: `Перевірка: гравець ${tag(t.seat)} — ${isMafiaRole(t.role) ? "мафія" : "не мафія"}.`,
      });
    }
  }
  const bossCheck = one("boss_check");
  if (bossCheck) {
    const t = bySeatId.get(bossCheck.targetId);
    if (t) {
      const text = `Ви перевірили гравця ${tag(t.seat)}: ${t.role === "sheriff" ? "шериф" : "не шериф"}.`;
      // шерифа знайдено — подальші перевірки Боса безглузді: кнопка більше не з'являється
      if (t.role === "sheriff") {
        await db
          .update(gamePlayers)
          .set({ canCheck: false })
          .where(and(eq(gamePlayers.gameId, g.id), eq(gamePlayers.userId, bossCheck.actorId)));
      }
      // результат перевірки Боса — лише для самого Боса (рядові мафіозі його не бачать)
      privateEvents.push({ toUserId: bossCheck.actorId, text });
    }
  }

  const deaths = [...victims]
    .map((id) => bySeatId.get(id)?.seat)
    .filter((s) => s != null)
    .sort((a, b) => a - b);
  // хто саме вбив: [{ seat, by: ["mafia","maniac"] }]
  const causes = [...victims]
    .map((id) => ({ seat: bySeatId.get(id)?.seat, by: causeOf.get(id) }))
    .filter((c) => c.seat != null)
    .sort((a, b) => a.seat - b.seat);
  // результат кожної дії (для сірих/жовтих статусів на іконках); приціл (mark) — тимчасовий, без результату
  const results = [];
  for (const a of acts) {
    let ok;
    if (a.kind === "shot") ok = !!causeOf.get(a.targetId)?.includes("mafia");
    else if (a.kind === "knife") ok = !!causeOf.get(a.targetId)?.includes("maniac");
    else if (a.kind === "heal") ok = saved.some((x) => x.target === a.targetId);
    else if (a.kind === "check" || a.kind === "boss_check") ok = true;
    else continue;
    results.push({ actorId: a.actorId, kind: a.kind, ok });
  }
  // зірвані напади (для публічного оголошення, якщо в грі ввімкнено «Оголошувати порятунок лікарем»)
  const saves = saved
    .map((s) => ({ seat: bySeatId.get(s.target)?.seat, by: s.by }))
    .filter((s) => s.seat != null);
  return { deaths, causes, saves, privateEvents, results };
}

// Ранок: убиті вибувають. Якщо загинув Бос — випадковий мафіозі стає новим Босом.
// causes: [{ seat, by: ["mafia"|"maniac"|"vote"] }] — запам'ятовуємо, як загинув гравець.
// opts.noSuccession: гра вже виграна — нового Боса/мера не призначаємо й не оголошуємо
export async function applyDeaths(db, g, deaths, causes = [], opts = {}) {
  if (!deaths.length) return [];
  await db
    .update(gamePlayers)
    .set({ alive: false, paused: false })
    .where(and(eq(gamePlayers.gameId, g.id), inArray(gamePlayers.seat, deaths)));
  for (const c of causes) {
    if (!c?.seat || !c.by?.length) continue;
    await db
      .update(gamePlayers)
      .set({ deathCause: c.by.join(",") })
      .where(and(eq(gamePlayers.gameId, g.id), eq(gamePlayers.seat, c.seat)));
  }

  const extra = [];
  const dead = await db
    .select({ role: gamePlayers.role, isMayor: gamePlayers.isMayor })
    .from(gamePlayers)
    .where(and(eq(gamePlayers.gameId, g.id), inArray(gamePlayers.seat, deaths)));
  if (!opts.noSuccession && dead.some((d) => d.role === "boss")) {
    const mafia = (await alivePlayers(db, g.id)).filter((p) => p.role === "mafia");
    if (mafia.length) {
      const pick = mafia[Math.floor(Math.random() * mafia.length)];
      await db
        .update(gamePlayers)
        .set({ role: "boss", canCheck: false })
        .where(and(eq(gamePlayers.gameId, g.id), eq(gamePlayers.userId, pick.userId)));
      const team = (await alivePlayers(db, g.id)).filter((p) => isMafiaRole(p.role));
      for (const p of team) {
        extra.push({
          toUserId: p.userId,
          text: p.userId === pick.userId ? "Ви — новий Бос мафії." : `Гравець ${tag(pick.seat)} став новобраним Босом.`,
        });
      }
    }
  }
  // загинув мер — призначаємо нового (спершу прості мирні, інакше лікар/шериф/адвокат/маніяк; мафія — ніколи)
  if (dead.some((d) => d.isMayor)) {
    await db
      .update(gamePlayers)
      .set({ isMayor: false })
      .where(and(eq(gamePlayers.gameId, g.id), inArray(gamePlayers.seat, deaths)));
    const alive = opts.noSuccession ? [] : await alivePlayers(db, g.id);
    const civ = alive.filter((p) => p.role === "civilian");
    const rest = alive.filter((p) => ["doctor", "sheriff", "lawyer", "maniac"].includes(p.role));
    const pool = civ.length ? civ : rest;
    if (pool.length) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      await db
        .update(gamePlayers)
        .set({ isMayor: true })
        .where(and(eq(gamePlayers.gameId, g.id), eq(gamePlayers.userId, pick.userId)));
      extra.push({ toUserId: pick.userId, text: "Вас призначено новим мером міста." });
    }
  }
  return extra;
}

// Тестові боти: випадково, із затримкою (ймовірність на кожне опитування).
export async function botsAct(db, g) {
  if (g.phase !== "night" || g.day < 2 || g.pausedRemainingMs != null) return;
  const players = await alivePlayers(db, g.id);
  const botRows = await db
    .select({ userId: gamePlayers.userId })
    .from(gamePlayers)
    .innerJoin(users, eq(users.id, gamePlayers.userId))
    .where(and(eq(gamePlayers.gameId, g.id), eq(users.isBot, true)));
  const botIds = new Set(botRows.map((b) => b.userId));
  for (const bot of players.filter((p) => botIds.has(p.userId))) {
    for (const kind of allowedKinds(bot)) {
      if (Math.random() > 0.3) continue;
      const have = await db
        .select({ id: nightActions.id })
        .from(nightActions)
        .where(
          and(
            eq(nightActions.gameId, g.id),
            eq(nightActions.night, g.day),
            eq(nightActions.actorId, bot.userId),
            eq(nightActions.kind, kind)
          )
        );
      if (have.length) continue;
      for (let i = 0; i < 6; i++) {
        const t = players[Math.floor(Math.random() * players.length)];
        const r = await submitAction(db, bot.userId, kind, t.seat);
        if (r.ok) break;
      }
    }
  }
}
