import { pgTable, serial, varchar, timestamp, integer } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(), // числовий ID, показується як 000001
  login: varchar("login", { length: 20 }).notNull(), // як ввів користувач
  loginLower: varchar("login_lower", { length: 20 }).notNull().unique(), // для унікальності без урахування регістру
  name: varchar("name", { length: 32 }).notNull(),
  passwordHash: varchar("password_hash", { length: 100 }).notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0), // хибні спроби входу підряд
  lockedUntil: timestamp("locked_until"), // блокування входу після 5 хибних спроб
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
