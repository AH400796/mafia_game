import { defineConfig } from "drizzle-kit";

// drizzle-kit сам не читає .env.local, тому підвантажуємо вручну (Node 20.12+).
try {
  process.loadEnvFile(".env.local");
} catch {}

export default defineConfig({
  schema: "./src/db/schema.js",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL },
});
