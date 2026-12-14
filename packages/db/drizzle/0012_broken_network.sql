ALTER TABLE "rank_history" ADD COLUMN "queue" text DEFAULT 'RANKED_SOLO_5x5' NOT NULL;--> statement-breakpoint
ALTER TABLE "rank_history" DROP CONSTRAINT "rank_history_puuid_taken_at_pk";--> statement-breakpoint
ALTER TABLE "rank_history" ADD CONSTRAINT "rank_history_puuid_queue_taken_at_pk" PRIMARY KEY("puuid","queue","taken_at");--> statement-breakpoint
ALTER TABLE "riot_accounts" ADD COLUMN "flex_rank" jsonb;--> statement-breakpoint
ALTER TABLE "riot_accounts" ADD COLUMN "last_season_flex_rank" jsonb;
