import {
  pgTable,
  serial,
  varchar,
  timestamp,
  integer,
  boolean,
  jsonb,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(), // числовий ID, показується як 000001
  login: varchar("login", { length: 20 }).notNull(), // як ввів користувач
  loginLower: varchar("login_lower", { length: 20 }).notNull().unique(), // для унікальності без урахування регістру
  name: varchar("name", { length: 32 }).notNull(),
  passwordHash: varchar("password_hash", { length: 100 }).notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0), // хибні спроби входу підряд
  lockedUntil: timestamp("locked_until"), // блокування входу після 5 хибних спроб
  waitingSince: timestamp("waiting_since"), // не null = "Очікуємо запрошення" (попередня згода)
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// status: lobby (збираємо гравців) | active (йде гра) | finished | cancelled
export const games = pgTable("games", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id")
    .notNull()
    .references(() => users.id),
  status: varchar("status", { length: 16 }).notNull().default("lobby"),
  settings: jsonb("settings"), // тривалості фаз і склад ролей (копія на момент створення)
  winner: varchar("winner", { length: 16 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  startedAt: timestamp("started_at"),
  finishedAt: timestamp("finished_at"),
});

// status: invited (запрошений) | accepted (прийняв) | declined (відмовився) | left (вийшов із гри, що йде)
// active = true, поки гравець "зайнятий" грою (прийняв у лобі або грає).
// Часткове унікальне обмеження гарантує: не більше однієї активної гри на гравця.
export const gamePlayers = pgTable(
  "game_players",
  {
    id: serial("id").primaryKey(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    status: varchar("status", { length: 16 }).notNull().default("invited"),
    active: boolean("active").notNull().default(false),
    role: varchar("role", { length: 16 }), // boss | mafia | sheriff | doctor | maniac | lawyer | mayor | civilian
    seat: integer("seat"), // випадковий номер 1..N (після старту гри)
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("game_players_game_user").on(t.gameId, t.userId),
    uniqueIndex("game_players_one_active").on(t.userId).where(sql`${t.active}`),
  ]
);

// Загальні налаштування сайту (наприклад, тривалості фаз): key -> value.
export const appSettings = pgTable("app_settings", {
  key: varchar("key", { length: 32 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
