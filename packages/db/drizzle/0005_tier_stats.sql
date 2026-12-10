CREATE TABLE "matchup_stats" (
	"champion_key" integer NOT NULL,
	"champion_id" text NOT NULL,
	"opponent_key" integer NOT NULL,
	"opponent_id" text NOT NULL,
	"role" text NOT NULL,
	"bracket" text NOT NULL,
	"region" text NOT NULL,
	"patch" text NOT NULL,
	"games" integer NOT NULL,
	"wins" integer NOT NULL,
	"gold_at_15" real,
	"xp_at_15" real,
	"cs_at_15" real,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "matchup_stats_pk" PRIMARY KEY("champion_key","opponent_key","role","bracket","region","patch")
);
--> statement-breakpoint
CREATE TABLE "tier_stats" (
	"champion_key" integer NOT NULL,
	"champion_id" text NOT NULL,
	"role" text NOT NULL,
	"bracket" text NOT NULL,
	"region" text NOT NULL,
	"patch" text NOT NULL,
	"games" integer NOT NULL,
	"wins" integer NOT NULL,
	"pick_rate" real,
	"ban_rate" real,
	"tier" text NOT NULL,
	"score" double precision NOT NULL,
	"rank" integer NOT NULL,
	"rank_delta" integer,
	"counters" jsonb NOT NULL,
	"sources" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "tier_stats_pk" PRIMARY KEY("champion_key","role","bracket","region","patch")
);
--> statement-breakpoint
CREATE INDEX "matchup_stats_scope" ON "matchup_stats" USING btree ("champion_key","bracket","region","patch");--> statement-breakpoint
CREATE INDEX "tier_stats_scope" ON "tier_stats" USING btree ("bracket","region","patch","role");