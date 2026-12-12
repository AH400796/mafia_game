import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { getTimers, saveTimers } from "@/lib/lobby";

export const GET = authed(async () => ({ timers: await getTimers(getDb()) }));

export const POST = authed(async (user, request) => {
  const body = await request.json().catch(() => ({}));
  return saveTimers(getDb(), body.timers);
});
