import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { submitVote } from "@/lib/vote";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  const seat = body.abstain ? "abstain" : body.targetSeat == null ? null : Number(body.targetSeat);
  return submitVote(getDb(), user.id, seat);
});
