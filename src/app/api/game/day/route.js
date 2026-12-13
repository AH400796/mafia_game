import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { submitDay } from "@/lib/day";
import { advanceIfDue } from "@/lib/engine";
import { getGameIdOf } from "@/lib/lobby";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  const seat = body.targetSeat == null ? null : Number(body.targetSeat);
  const db = getDb();
  const r = await submitDay(db, user.id, String(body.kind), seat);
  const gameId = r.ok ? await getGameIdOf(db, user.id) : null;
  if (gameId) await advanceIfDue(db, gameId);
  return r;
});
