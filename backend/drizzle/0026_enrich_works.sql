ALTER TABLE "enrichments" DROP CONSTRAINT "enrichments_one_owner_check";--> statement-breakpoint
ALTER TABLE "music_tracks" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "music_tracks" ADD COLUMN "enrich_claimed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "music_tracks" ADD COLUMN "enrich_skipped_reason" text;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "enrich_claimed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "enrich_skipped_reason" text;--> statement-breakpoint
ALTER TABLE "poems" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "poems" ADD COLUMN "enrich_claimed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "poems" ADD COLUMN "enrich_skipped_reason" text;--> statement-breakpoint
ALTER TABLE "enrichments" ADD COLUMN "novel_id" uuid;--> statement-breakpoint
ALTER TABLE "enrichments" ADD COLUMN "poem_id" uuid;--> statement-breakpoint
ALTER TABLE "enrichments" ADD COLUMN "track_id" uuid;--> statement-breakpoint
ALTER TABLE "enrichments" ADD CONSTRAINT "enrichments_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrichments" ADD CONSTRAINT "enrichments_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrichments" ADD CONSTRAINT "enrichments_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrichments_novel_id_idx" ON "enrichments" USING btree ("novel_id");--> statement-breakpoint
CREATE INDEX "enrichments_poem_id_idx" ON "enrichments" USING btree ("poem_id");--> statement-breakpoint
CREATE INDEX "enrichments_track_id_idx" ON "enrichments" USING btree ("track_id");--> statement-breakpoint
ALTER TABLE "enrichments" ADD CONSTRAINT "enrichments_one_owner_check" CHECK (num_nonnulls("enrichments"."artist_id", "enrichments"."painting_id", "enrichments"."novel_id", "enrichments"."poem_id", "enrichments"."track_id") = 1);