import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";

const COOKIE = "session";
export const NO_PASSWORD = "!google"; // акаунт створено через Google, пароля нема
const MAX_AGE = 60 * 60 * 24 * 30; // 30 днів

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET має бути не коротшим за 32 символи");
  return new TextEncoder().encode(secret);
}

export async function createSession(userId) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

// Короткоживучий підписаний токен (наприклад, дозвіл на обʼєднання акаунтів).
export async function signShort(payload, seconds = 600) {
  return new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${seconds}s`).sign(key());
}
export async function verifyShort(token) {
  try {
    return (await jwtVerify(token, key())).payload;
  } catch {
    return null;
  }
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

// Повертає { id, login, name } або null.
export async function getCurrentUser() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const [u] = await getDb()
      .select({ id: users.id, login: users.login, name: users.name, googleId: users.googleId, email: users.email, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, payload.uid))
      .limit(1);
    if (!u) return null;
    // у клієнт не віддаємо хеш/ідентифікатор Google — лише прапорці
    const { googleId, passwordHash, ...rest } = u;
    return { ...rest, googleLinked: !!googleId, hasPassword: passwordHash !== NO_PASSWORD };
  } catch {
    return null;
  }
}
