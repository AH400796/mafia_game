import { NextResponse } from "next/server";
import { destroySession, getCurrentUser } from "@/lib/session";
import { getDb } from "@/db";
import { leaveGame, setWaiting } from "@/lib/lobby";

// Вихід із сайту автоматично виводить і з гри (або скасовує очікування).
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (user) {
      const db = getDb();
      await leaveGame(db, user.id);
      await setWaiting(db, user.id, false);
    }
  } catch (e) {
    console.error("logout cleanup error", e);
  }
  await destroySession();
  return NextResponse.json({ ok: true });
}
