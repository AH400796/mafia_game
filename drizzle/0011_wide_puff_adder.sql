CREATE TABLE "vote_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"game_id" integer NOT NULL,
	"day" integer NOT NULL,
	"voter_id" integer NOT NULL,
	"target_id" integer,
	"action" varchar(8) NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vote_log" ADD CONSTRAINT "vote_log_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote_log" ADD CONSTRAINT "vote_log_voter_id_users_id_fk" FOREIGN KEY ("voter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;