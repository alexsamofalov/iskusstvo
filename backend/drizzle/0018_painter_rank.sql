ALTER TABLE "artists" ADD COLUMN "popularity" integer;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "top_rank" integer;--> statement-breakpoint
CREATE INDEX "artists_top_rank_idx" ON "artists" USING btree ("top_rank");