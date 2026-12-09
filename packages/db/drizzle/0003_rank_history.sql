CREATE TABLE "rank_history" (
	"puuid" text NOT NULL,
	"season" integer NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"tier" text NOT NULL,
	"division" text,
	"lp" integer NOT NULL,
	"wins" integer NOT NULL,
	"losses" integer NOT NULL,
	CONSTRAINT "rank_history_puuid_taken_at_pk" PRIMARY KEY("puuid","taken_at")
);
--> statement-breakpoint
ALTER TABLE "riot_accounts" ADD COLUMN "last_season_rank" jsonb;--> statement-breakpoint
CREATE INDEX "rank_history_season" ON "rank_history" USING btree ("season");