import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { inviteToGame } from "@/lib/lobby";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return inviteToGame(getDb(), user.id, body.userIds);
});
