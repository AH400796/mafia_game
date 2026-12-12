import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { setPause } from "@/lib/engine";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return setPause(getDb(), user.id, !!body.on);
});
