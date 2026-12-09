CREATE TABLE "merged_builds" (
	"champion_key" integer NOT NULL,
	"role" text NOT NULL,
	"patch" text NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "merged_builds_champion_key_role_patch_pk" PRIMARY KEY("champion_key","role","patch")
);
