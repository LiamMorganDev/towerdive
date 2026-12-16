-- Looks become per linked account: each user's one look is copied onto every link they have now; users with no link keep nothing.
ALTER TABLE "profile_customisations" DROP CONSTRAINT "profile_customisations_pkey";--> statement-breakpoint
ALTER TABLE "profile_customisations" ADD COLUMN "puuid" text;--> statement-breakpoint
INSERT INTO "profile_customisations" ("user_id", "puuid", "splash_champion", "splash_skin", "splash_focus_y", "theme", "fav_champions", "bio", "texture_strength", "updated_at")
  SELECT c."user_id", l."puuid", c."splash_champion", c."splash_skin", c."splash_focus_y", c."theme", c."fav_champions", c."bio", c."texture_strength", c."updated_at"
  FROM "profile_customisations" c JOIN "user_riot_links" l ON l."user_id" = c."user_id"
  WHERE c."puuid" IS NULL;--> statement-breakpoint
DELETE FROM "profile_customisations" WHERE "puuid" IS NULL;--> statement-breakpoint
ALTER TABLE "profile_customisations" ALTER COLUMN "puuid" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_customisations" ADD CONSTRAINT "profile_customisations_user_id_puuid_pk" PRIMARY KEY("user_id","puuid");
