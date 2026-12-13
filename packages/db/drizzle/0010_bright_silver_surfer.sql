CREATE TABLE "profile_customisations" (
	"user_id" text PRIMARY KEY NOT NULL,
	"splash_champion" text,
	"splash_skin" integer,
	"theme" text,
	"fav_champions" text[] DEFAULT '{}' NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_riot_links" ADD COLUMN "show_look" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_riot_links" ADD COLUMN "list_as_alt" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_customisations" ADD CONSTRAINT "profile_customisations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;