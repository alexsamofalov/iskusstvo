ALTER TABLE "image_uploads" ADD COLUMN "dominant_color" text;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "placeholder" text;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "content_sha256" text;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "duplicate_of" uuid;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD CONSTRAINT "image_uploads_duplicate_of_image_uploads_id_fk" FOREIGN KEY ("duplicate_of") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "image_uploads_content_sha256_key" ON "image_uploads" USING btree ("content_sha256") WHERE "image_uploads"."duplicate_of" IS NULL;--> statement-breakpoint
CREATE INDEX "image_uploads_date_add_id_idx" ON "image_uploads" USING btree ("date_add","id");--> statement-breakpoint
CREATE INDEX "image_uploads_unfinished_updated_at_idx" ON "image_uploads" USING btree ("updated_at") WHERE "image_uploads"."status" IN ('pending', 'processing');