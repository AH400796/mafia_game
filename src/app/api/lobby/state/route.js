import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { getLobbyState } from "@/lib/lobby";

export const GET = authed((user) => getLobbyState(getDb(), user.id));
