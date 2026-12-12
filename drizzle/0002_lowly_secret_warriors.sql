CREATE TABLE "app_settings" (
	"key" varchar(32) PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "role" varchar(16);--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "seat" integer;