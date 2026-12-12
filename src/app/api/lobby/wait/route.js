import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { setWaiting } from "@/lib/lobby";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return setWaiting(getDb(), user.id, !!body.on);
});
