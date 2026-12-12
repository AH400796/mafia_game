import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { changePassword } from "@/lib/account";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return changePassword(getDb(), user.id, body.current, body.next);
});
