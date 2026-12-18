CREATE TYPE "public"."image_source" AS ENUM('url', 'upload');--> statement-breakpoint
ALTER TYPE "public"."image_upload_status" ADD VALUE 'awaiting_upload' BEFORE 'pending';--> statement-breakpoint
ALTER TABLE "image_uploads" ALTER COLUMN "original_url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "source" "image_source" DEFAULT 'url' NOT NULL;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD CONSTRAINT "image_uploads_source_url_check" CHECK (("image_uploads"."source" = 'url') = ("image_uploads"."original_url" IS NOT NULL));