import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { leaveGame } from "@/lib/lobby";

export const POST = authed((user) => leaveGame(getDb(), user.id));
