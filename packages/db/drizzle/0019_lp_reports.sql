CREATE TABLE "lp_reports" (
	"platform" text NOT NULL,
	"riot_id_key" text NOT NULL,
	"match_id" text NOT NULL,
	"queue" text NOT NULL,
	"lp_delta" integer NOT NULL,
	"tier" text NOT NULL,
	"division" text,
	"lp" integer NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"reported_at" timestamp with time zone NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "lp_reports_riot_id_key_match_id_pk" PRIMARY KEY("riot_id_key","match_id")
);
--> statement-breakpoint
CREATE INDEX "lp_reports_player" ON "lp_reports" USING btree ("platform","riot_id_key");