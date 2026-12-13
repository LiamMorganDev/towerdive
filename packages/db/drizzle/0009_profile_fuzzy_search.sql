CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "riot_accounts_riot_id_key_trgm" ON "riot_accounts" USING gin ("riot_id_key" gin_trgm_ops);