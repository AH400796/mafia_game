import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { changeName } from "@/lib/account";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return changeName(getDb(), user.id, body.name);
});
