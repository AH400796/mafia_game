CREATE TABLE "game_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"game_id" integer NOT NULL,
	"day" integer NOT NULL,
	"period" varchar(8) NOT NULL,
	"text" varchar(400) NOT NULL,
	"to_user_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "alive" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "phase" varchar(20);--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "day" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "phase_ends_at" timestamp;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "paused_remaining_ms" integer;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "phase_data" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_bot" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "game_events" ADD CONSTRAINT "game_events_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_events_game" ON "game_events" USING btree ("game_id","id");