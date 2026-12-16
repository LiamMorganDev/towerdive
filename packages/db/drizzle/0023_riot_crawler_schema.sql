CREATE TABLE "crawl_players" (
	"platform" text NOT NULL,
	"puuid" text NOT NULL,
	"tier" text NOT NULL,
	"division" text,
	"ladder_seen_at" timestamp with time zone NOT NULL,
	"last_crawled_at" timestamp with time zone,
	"match_cursor" timestamp with time zone,
	CONSTRAINT "crawl_players_platform_puuid_pk" PRIMARY KEY("platform","puuid")
);
--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "primary_style" integer;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "perks" integer[];--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "shards" integer[];--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "skill_order" text[];--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "item_purchases" jsonb;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "gold_at_15" integer;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "cs_at_15" integer;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "xp_at_15" integer;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "lane_opponent_puuid" text;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "lane_opponent_champion_id" text;--> statement-breakpoint
ALTER TABLE "match_participants" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "tier_bracket" text;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "crawled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "crawl_players_sample" ON "crawl_players" USING btree ("platform","tier","last_crawled_at" NULLS FIRST);--> statement-breakpoint
CREATE INDEX "matches_crawled_patch" ON "matches" USING btree ("patch") WHERE "matches"."crawled";