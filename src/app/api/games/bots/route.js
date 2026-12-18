import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { addBots, removeBots } from "@/lib/lobby";

// Тестові боти: вмикаються змінною ENABLE_BOTS=true (.env.local або Vercel → Environment Variables)
export const POST = authed(async (user, request) => {
  if (process.env.ENABLE_BOTS !== "true") return { error: "Боти вимкнені", status: 403 };
  const body = await request.json().catch(() => ({}));
  return body.remove ? removeBots(getDb(), user.id) : addBots(getDb(), user.id, body.count);
});
