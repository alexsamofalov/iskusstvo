ALTER TABLE "audio_uploads" ADD COLUMN "license" text;--> statement-breakpoint
ALTER TABLE "audio_uploads" ADD COLUMN "credit" text;--> statement-breakpoint
ALTER TABLE "audio_uploads" ADD COLUMN "source_page_url" text;--> statement-breakpoint
ALTER TABLE "audio_uploads" ADD CONSTRAINT "audio_uploads_license_check" CHECK ("audio_uploads"."license" IN ('pd', 'cc0'));