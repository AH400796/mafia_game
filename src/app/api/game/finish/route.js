import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { finishEarly } from "@/lib/engine";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return finishEarly(getDb(), user.id, body.winner);
});
