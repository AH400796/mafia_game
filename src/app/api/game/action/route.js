import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { submitAction } from "@/lib/night";

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  const seat = body.targetSeat == null ? null : Number(body.targetSeat);
  return submitAction(getDb(), user.id, String(body.kind), seat);
});
