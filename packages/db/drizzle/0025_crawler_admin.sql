CREATE TABLE "crawl_platforms" (
	"platform" text PRIMARY KEY NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "crawled_at" timestamp with time zone;--> statement-breakpoint
UPDATE "matches" SET "crawled_at" = "started_at" WHERE "crawled" AND "crawled_at" IS NULL;--> statement-breakpoint
CREATE INDEX "matches_crawled_at" ON "matches" USING btree ("platform","crawled_at") WHERE "matches"."crawled";
