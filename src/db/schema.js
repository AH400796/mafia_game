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
  index,
  text,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(), // числовий ID, показується як 000001
  login: varchar("login", { length: 100 }).notNull(), // як ввів користувач (для Google-акаунтів — gmail)
  loginLower: varchar("login_lower", { length: 100 }).notNull().unique(), // для унікальності без урахування регістру
  googleId: varchar("google_id", { length: 64 }).unique(), // sub із Google (вхід через Google), null = не привʼязано
  email: varchar("email", { length: 254 }), // пошта Google-акаунта (лише якщо привʼязано)
  name: varchar("name", { length: 32 }).notNull(),
  passwordHash: varchar("password_hash", { length: 100 }).notNull(),
  failedAttempts: integer("failed_attempts").notNull().default(0), // хибні спроби входу підряд
  lockedUntil: timestamp("locked_until"), // блокування входу після 5 хибних спроб
  waitingSince: timestamp("waiting_since"), // не null = "Очікуємо запрошення" (попередня згода)
  isBot: boolean("is_bot").notNull().default(false), // тестовий бот (без входу на сайт)
  lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(), // остання активність (будь-який запит від клієнта)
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
  // Рух гри: поточна фаза, добa, час закінчення фази (таймер рахується з цього часу)
  phase: varchar("phase", { length: 20 }),
  day: integer("day").notNull().default(0),
  phaseEndsAt: timestamp("phase_ends_at"),
  pausedRemainingMs: integer("paused_remaining_ms"), // не null = гра на паузі, стільки лишилось фази
  phaseData: jsonb("phase_data"), // допоміжні дані фази (порядок промов тощо)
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
    initialRole: varchar("initial_role", { length: 16 }), // роль, видана на старті (role може змінитись: новий Бос)
    seat: integer("seat"), // випадковий номер 1..N (після старту гри)
    alive: boolean("alive").notNull().default(true),
    paused: boolean("paused").notNull().default(false), // гравець натиснув "Пауза"
    isMayor: boolean("is_mayor").notNull().default(false), // таємний титул мера (може лежати поверх будь-якої мирної ролі)
    canCheck: boolean("can_check").notNull().default(true), // Бос: чи може перевіряти шерифа (новобраний Бос — ні)
    exitAt: timestamp("exit_at"), // після кінця гри: коли автоматично повернути гравця в лобі
    exitRemainingMs: integer("exit_remaining_ms"), // пауза на екрані результатів: скільки лишалось до автовиходу
    deathCause: varchar("death_cause", { length: 32 }), // як загинув: mafia | maniac | mafia,maniac | vote (бачать усі)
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

// Журнал гри. toUserId не null — запис видно лише цьому гравцю ("лише для вас").
export const gameEvents = pgTable(
  "game_events",
  {
    id: serial("id").primaryKey(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id),
    day: integer("day").notNull(),
    period: varchar("period", { length: 8 }).notNull(), // night | day
    text: varchar("text", { length: 400 }).notNull(),
    toUserId: integer("to_user_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("game_events_game").on(t.gameId, t.id)]
);

// Висування кандидатур у день (одна на промовця за день; змінити/скасувати можна під час своєї промови)
export const nominations = pgTable(
  "nominations",
  {
    id: serial("id").primaryKey(),
    gameId: integer("game_id").notNull().references(() => games.id),
    day: integer("day").notNull(),
    nominatorId: integer("nominator_id").notNull().references(() => users.id),
    targetId: integer("target_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.gameId, t.day, t.nominatorId)]
);

// Голоси на шибениці: один голос на гравця за день (можна змінити до кінця голосування)
export const votes = pgTable(
  "votes",
  {
    id: serial("id").primaryKey(),
    gameId: integer("game_id").notNull().references(() => games.id),
    day: integer("day").notNull(),
    voterId: integer("voter_id").notNull().references(() => users.id),
    targetId: integer("target_id").references(() => users.id), // null = утримався від голосування
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.gameId, t.day, t.voterId)]
);

// Журнал голосування: кожна дія (віддав / змінив / зняв голос) окремим рядком, у порядку подій.
// У публічний журнал гри ці рядки потрапляють лише після оголошення вироку; також корисно для аналітики.
export const voteLog = pgTable("vote_log", {
  id: serial("id").primaryKey(),
  gameId: integer("game_id").notNull().references(() => games.id),
  day: integer("day").notNull(),
  voterId: integer("voter_id").notNull().references(() => users.id),
  targetId: integer("target_id"), // null = зняв голос
  action: varchar("action", { length: 8 }).notNull(), // cast | change | unvote
  text: text("text").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Нічні дії: один рядок на (гра, ніч, гравець, вид дії). Відсутність рядка = дію пропущено.
export const nightActions = pgTable(
  "night_actions",
  {
    id: serial("id").primaryKey(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id),
    night: integer("night").notNull(),
    actorId: integer("actor_id").notNull(),
    kind: varchar("kind", { length: 12 }).notNull(), // mark | shot | boss_check | knife | heal | check | protect
    targetId: integer("target_id").notNull(),
    result: varchar("result", { length: 8 }), // ok | fail — результат дії (пишеться, коли дію розв'язано)
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique("night_actions_unique").on(t.gameId, t.night, t.actorId, t.kind)]
);
