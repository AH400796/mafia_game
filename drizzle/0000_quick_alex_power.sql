CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"login" varchar(20) NOT NULL,
	"login_lower" varchar(20) NOT NULL,
	"name" varchar(32) NOT NULL,
	"password_hash" varchar(100) NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_login_lower_unique" UNIQUE("login_lower")
);
