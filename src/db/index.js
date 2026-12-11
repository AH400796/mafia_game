import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// Підключення створюється лише коли потрібне (щоб build працював без DATABASE_URL).
let db;
export function getDb() {
  if (!db) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL не задано");
    db = drizzle(neon(process.env.DATABASE_URL), { schema });
  }
  return db;
}
