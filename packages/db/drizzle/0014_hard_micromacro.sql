ALTER TABLE "squads" ADD COLUMN "tag" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "icon_type" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "icon_value" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "theme" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "splash_champion" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "splash_skin" integer;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "signature_champions" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "default_queue" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "default_season" text;