ALTER TABLE "favourites" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "favourites" f SET "position" = o.rn FROM (
  SELECT "user_id", "platform", "riot_id_key",
    (row_number() OVER (PARTITION BY "user_id" ORDER BY "created_at" DESC, "riot_id_key" ASC) - 1)::int AS rn
  FROM "favourites"
) o WHERE f."user_id" = o."user_id" AND f."platform" = o."platform" AND f."riot_id_key" = o."riot_id_key";--> statement-breakpoint
ALTER TABLE "favourites" ALTER COLUMN "position" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "user_riot_links" ADD COLUMN "share_status" boolean DEFAULT true NOT NULL;
