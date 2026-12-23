import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { authed } from "@/lib/route";
import { verifyShort } from "@/lib/session";
import { mergeAccounts } from "@/lib/merge";
import { cookies } from "next/headers";

// Підтверджене користувачем обʼєднання: дозвіл дає підписана cookie g_merge (її видає callback після входу через Google).
export const POST = authed(async (user) => {
  const jar = await cookies();
  const p = await verifyShort(jar.get("g_merge")?.value || "");
  if (!p || p.to !== user.id) return { error: "Дозвіл на обʼєднання застарів. Почніть привʼязку Google ще раз", status: 400 };
  const r = await mergeAccounts(getDb(), p.to, p.from);
  if (r.error) return r;
  jar.delete("g_merge");
  return { ok: true };
});
