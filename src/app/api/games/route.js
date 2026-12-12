import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { createGame } from "@/lib/lobby";

export const POST = authed((user) => createGame(getDb(), user.id));
