import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createSession } from "@/lib/session";
import { validateLogin, validatePassword, validateName } from "@/lib/validation";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const login = String(body.login || "").trim();
  const name = String(body.name || "").trim();
  const password = String(body.password || "");

  const errors = {};
  const eLogin = validateLogin(login);
  const eName = validateName(name);
  const ePass = validatePassword(password);
  if (eLogin) errors.login = eLogin;
  if (eName) errors.name = eName;
  if (ePass) errors.password = ePass;
  if (Object.keys(errors).length) return NextResponse.json({ errors }, { status: 400 });

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const [u] = await getDb()
      .insert(users)
      .values({ login, loginLower: login.toLowerCase(), name, passwordHash })
      .returning({ id: users.id });
    await createSession(u.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const code = e?.code || e?.cause?.code;
    if (code === "23505") {
      return NextResponse.json({ errors: { login: "Цей логін уже зайнятий" } }, { status: 409 });
    }
    console.error("register error", e);
    return NextResponse.json({ errors: { form: "Помилка сервера. Спробуйте пізніше" } }, { status: 500 });
  }
}
