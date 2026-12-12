import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { respondToInvite } from "@/lib/lobby";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return respondToInvite(getDb(), user.id, Number(body.gameId), !!body.accept);
});
