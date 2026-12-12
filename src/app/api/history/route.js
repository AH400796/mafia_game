import { authed } from "@/lib/route";
import { getDb } from "@/db";
import { getHistory } from "@/lib/lobby";

export const GET = authed((user) => getHistory(getDb(), user.id));
