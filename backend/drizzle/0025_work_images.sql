ALTER TABLE "novels" ADD COLUMN "image_id" uuid;--> statement-breakpoint
ALTER TABLE "poems" ADD COLUMN "image_id" uuid;--> statement-breakpoint
ALTER TABLE "novels" ADD CONSTRAINT "novels_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poems" ADD CONSTRAINT "poems_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;