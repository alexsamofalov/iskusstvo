ALTER TABLE "document_uploads" ADD COLUMN "license" text;--> statement-breakpoint
ALTER TABLE "document_uploads" ADD COLUMN "credit" text;--> statement-breakpoint
ALTER TABLE "document_uploads" ADD COLUMN "source_page_url" text;--> statement-breakpoint
ALTER TABLE "document_uploads" ADD CONSTRAINT "document_uploads_license_check" CHECK ("document_uploads"."license" IN ('pd', 'cc0'));