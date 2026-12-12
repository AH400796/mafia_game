// Зміна імені та пароля. Приймають db першим аргументом.
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { users } from "../db/schema";
import { validateName, validatePassword } from "./validation";

const MAX_FAILS = 5;
const LOCK_MS = 60 * 1000;

export async function changeName(db, userId, nameInput) {
  const name = String(nameInput || "").trim();
  const e = validateName(name);
  if (e) return { error: e, status: 400 };
  await db.update(users).set({ name }).where(eq(users.id, userId));
  return { ok: true, name };
}

// Той самий захист від підбору, що й при вході: 5 хибних спроб → пауза 1 хв.
export async function changePassword(db, userId, current, next) {
  const e = validatePassword(String(next || ""));
  if (e) return { error: e, status: 400 };
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (!u) return { error: "Користувача не знайдено", status: 404 };

  if (u.lockedUntil && u.lockedUntil > new Date()) {
    const sec = Math.ceil((u.lockedUntil - new Date()) / 1000);
    return { error: `Забагато спроб. Спробуйте за ${sec} с`, status: 429 };
  }
  const ok = await bcrypt.compare(String(current || ""), u.passwordHash);
  if (!ok) {
    const fails = u.failedAttempts + 1;
    if (fails >= MAX_FAILS) {
      await db
        .update(users)
        .set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) })
        .where(eq(users.id, u.id));
      return { error: "Забагато спроб. Спробуйте за 60 с", status: 429 };
    }
    await db.update(users).set({ failedAttempts: fails }).where(eq(users.id, u.id));
    return { error: "Невірний поточний пароль", status: 401 };
  }
  const passwordHash = await bcrypt.hash(String(next), 10);
  await db
    .update(users)
    .set({ passwordHash, failedAttempts: 0, lockedUntil: null })
    .where(eq(users.id, u.id));
  return { ok: true };
}
