import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createSession } from "@/lib/session";

const MAX_FAILS = 5;
const LOCK_MS = 60 * 1000;
const BAD = "Невірний логін або пароль";
// Хеш-пустушка, щоб час відповіді не видавав, чи існує логін.
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const login = String(body.login || "").trim().toLowerCase();
  const password = String(body.password || "");

  try {
    const db = getDb();
    const [u] = await db.select().from(users).where(eq(users.loginLower, login)).limit(1);

    if (!u || u.isBot) {
      await bcrypt.compare(password, DUMMY_HASH);
      return NextResponse.json({ errors: { password: BAD } }, { status: 401 });
    }

    if (u.lockedUntil && u.lockedUntil > new Date()) {
      const sec = Math.ceil((u.lockedUntil - new Date()) / 1000);
      return NextResponse.json(
        { errors: { password: `Забагато спроб. Спробуйте за ${sec} с` } },
        { status: 429 }
      );
    }

    const ok = await bcrypt.compare(password, u.passwordHash);
    if (!ok) {
      const fails = u.failedAttempts + 1;
      if (fails >= MAX_FAILS) {
        await db
          .update(users)
          .set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) })
          .where(eq(users.id, u.id));
        return NextResponse.json(
          { errors: { password: "Забагато спроб. Спробуйте за 60 с" } },
          { status: 429 }
        );
      }
      await db.update(users).set({ failedAttempts: fails }).where(eq(users.id, u.id));
      return NextResponse.json({ errors: { password: BAD } }, { status: 401 });
    }

    if (u.failedAttempts || u.lockedUntil) {
      await db.update(users).set({ failedAttempts: 0, lockedUntil: null }).where(eq(users.id, u.id));
    }
    await createSession(u.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("login error", e);
    return NextResponse.json({ errors: { form: "Помилка сервера. Спробуйте пізніше" } }, { status: 500 });
  }
}
