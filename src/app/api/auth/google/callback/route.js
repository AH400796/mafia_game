import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createSession, getCurrentUser, NO_PASSWORD, signShort } from "@/lib/session";
import { exchangeCode, googleConfigured } from "@/lib/google";

export async function GET(request) {
  const url = new URL(request.url);
  const back = (code) => {
    const res = NextResponse.redirect(new URL(`/?authMsg=${code}`, url.origin));
    res.cookies.delete("g_state");
    return res;
  };
  if (!googleConfigured()) return back("not_configured");
  if (url.searchParams.get("error")) return back("denied");

  const cookie = request.cookies.get("g_state")?.value || "";
  const [state, mode] = cookie.split(".");
  const code = url.searchParams.get("code");
  if (!code || !state || state !== url.searchParams.get("state")) return back("state");

  try {
    const g = await exchangeCode(url.origin, code);
    const db = getDb();
    const [byGoogle] = await db.select().from(users).where(eq(users.googleId, g.sub)).limit(1);

    if (mode === "link") {
      const me = await getCurrentUser();
      if (!me) return back("state");
      if (byGoogle && byGoogle.id !== me.id) {
        // цей Google уже є окремим акаунтом — пропонуємо обʼєднати (підтвердження в діалозі)
        const res = NextResponse.redirect(new URL("/?authMsg=merge", url.origin));
        res.cookies.delete("g_state");
        res.cookies.set("g_merge", await signShort({ from: byGoogle.id, to: me.id }), {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 600,
        });
        return res;
      }
      await db.update(users).set({ googleId: g.sub, email: g.email }).where(eq(users.id, me.id));
      return back("linked");
    }

    let uid = byGoogle?.id;
    if (!uid) {
      if (mode === "login") return back("no_account");
      // реєстрація: логін = gmail
      const name = (g.name || g.email.split("@")[0]).slice(0, 32);
      try {
        const [u] = await db
          .insert(users)
          .values({ login: g.email, loginLower: g.email, name, passwordHash: NO_PASSWORD, googleId: g.sub, email: g.email })
          .returning({ id: users.id });
        uid = u.id;
      } catch (e) {
        const c = e?.code || e?.cause?.code;
        if (c === "23505") return back("taken");
        throw e;
      }
    }
    await createSession(uid);
    const res = NextResponse.redirect(new URL("/", url.origin));
    res.cookies.delete("g_state");
    return res;
  } catch (e) {
    console.error("google auth error", e);
    return back("failed");
  }
}
