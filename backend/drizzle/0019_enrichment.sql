CREATE TABLE "enrichments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"artist_id" uuid,
	"painting_id" uuid,
	"agent" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enrichments_one_owner_check" CHECK (("enrichments"."artist_id" IS NULL) <> ("enrichments"."painting_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "enrich_claimed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "enrich_skipped_reason" text;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "enriched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "enrich_claimed_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "enrich_skipped_reason" text;--> statement-breakpoint
ALTER TABLE "enrichments" ADD CONSTRAINT "enrichments_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrichments" ADD CONSTRAINT "enrichments_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrichments_artist_id_idx" ON "enrichments" USING btree ("artist_id");--> statement-breakpoint
CREATE INDEX "enrichments_painting_id_idx" ON "enrichments" USING btree ("painting_id");