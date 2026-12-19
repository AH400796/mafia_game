import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { startGame } from "@/lib/lobby";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return startGame(getDb(), user.id, body.roles, { openVoting: !!body.openVoting, announceHeal: !!body.announceHeal });
});
