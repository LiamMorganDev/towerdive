CREATE TABLE "match_participants" (
	"match_id" text NOT NULL,
	"slot" integer NOT NULL,
	"puuid" text,
	"game_name" text NOT NULL,
	"tag_line" text NOT NULL,
	"champion_id" text NOT NULL,
	"champion_name" text NOT NULL,
	"team" text NOT NULL,
	"role" text NOT NULL,
	"win" boolean NOT NULL,
	"kills" integer NOT NULL,
	"deaths" integer NOT NULL,
	"assists" integer NOT NULL,
	"cs" integer NOT NULL,
	"damage" integer NOT NULL,
	"gold" integer NOT NULL,
	"vision_score" integer NOT NULL,
	"items" integer[] NOT NULL,
	"placement" integer NOT NULL,
	CONSTRAINT "match_participants_match_id_slot_pk" PRIMARY KEY("match_id","slot")
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"platform" text NOT NULL,
	"queue" text NOT NULL,
	"patch" text NOT NULL,
	"season" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_sec" integer NOT NULL,
	"remake" boolean NOT NULL,
	"winning_team" text NOT NULL,
	"first_dragon" text
);
--> statement-breakpoint
CREATE TABLE "riot_accounts" (
	"puuid" text PRIMARY KEY NOT NULL,
	"platform" text NOT NULL,
	"game_name" text NOT NULL,
	"tag_line" text NOT NULL,
	"riot_id_key" text NOT NULL,
	"level" integer NOT NULL,
	"profile_icon_id" integer NOT NULL,
	"rank" jsonb,
	"champion_pool" jsonb NOT NULL,
	"sources" jsonb NOT NULL,
	"refreshed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_participants_puuid" ON "match_participants" USING btree ("puuid");--> statement-breakpoint
CREATE INDEX "matches_season" ON "matches" USING btree ("season");--> statement-breakpoint
CREATE UNIQUE INDEX "riot_accounts_platform_riot_id_key" ON "riot_accounts" USING btree ("platform","riot_id_key");