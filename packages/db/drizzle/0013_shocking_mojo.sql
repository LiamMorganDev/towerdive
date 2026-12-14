CREATE TABLE "squad_members" (
	"squad_id" text NOT NULL,
	"platform" text NOT NULL,
	"riot_id_key" text NOT NULL,
	"game_name" text NOT NULL,
	"tag_line" text NOT NULL,
	"puuid" text,
	"role" text,
	"added_at" timestamp with time zone NOT NULL,
	CONSTRAINT "squad_members_squad_id_riot_id_key_pk" PRIMARY KEY("squad_id","riot_id_key")
);
--> statement-breakpoint
CREATE TABLE "squads" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"tagline" text DEFAULT '' NOT NULL,
	"icon_id" integer,
	"platform" text NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "squads_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squads" ADD CONSTRAINT "squads_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "squad_members_puuid" ON "squad_members" USING btree ("puuid");--> statement-breakpoint
CREATE INDEX "squads_owner_id" ON "squads" USING btree ("owner_id");