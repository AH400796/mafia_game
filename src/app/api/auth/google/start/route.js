import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { authUrl, googleConfigured } from "@/lib/google";
import { getCurrentUser } from "@/lib/session";

// ?mode=login | register | link
export async function GET(request) {
  const url = new URL(request.url);
  const back = (code) => NextResponse.redirect(new URL(`/?authMsg=${code}`, url.origin));
  if (!googleConfigured()) return back("not_configured");

  let mode = url.searchParams.get("mode");
  if (!["login", "register", "link"].includes(mode)) mode = "login";
  if (mode === "link" && !(await getCurrentUser())) return back("state");

  const state = randomBytes(24).toString("hex");
  const res = NextResponse.redirect(authUrl(url.origin, state));
  res.cookies.set("g_state", `${state}.${mode}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}
