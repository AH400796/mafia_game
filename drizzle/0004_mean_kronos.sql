CREATE TABLE "night_actions" (
	"id" serial PRIMARY KEY NOT NULL,
	"game_id" integer NOT NULL,
	"night" integer NOT NULL,
	"actor_id" integer NOT NULL,
	"kind" varchar(12) NOT NULL,
	"target_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "night_actions_unique" UNIQUE("game_id","night","actor_id","kind")
);
--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "can_check" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "night_actions" ADD CONSTRAINT "night_actions_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;