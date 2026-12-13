import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { getHistoryGame } from "@/lib/lobby";

export const GET = authed((user, request) => {
  const id = Number(new URL(request.url).searchParams.get("id"));
  return getHistoryGame(getDb(), user.id, id);
});
