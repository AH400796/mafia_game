import { pgTable, serial, varchar, timestamp } from "drizzle-orm/pg-core";

// Поки що лише користувачі (слайс 2: реєстрація/вхід).
// Таблиці ігор додамо після обговорення схеми.
export const users = pgTable("users", {
  id: serial("id").primaryKey(), // числовий ID, показується як 000001
  login: varchar("login", { length: 32 }).notNull().unique(), // латиницею
  name: varchar("name", { length: 64 }).notNull(),
  passwordHash: varchar("password_hash", { length: 100 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
