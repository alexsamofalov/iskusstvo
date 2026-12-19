CREATE TYPE "public"."document_format" AS ENUM('pdf', 'epub');--> statement-breakpoint
CREATE TYPE "public"."document_upload_status" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "document_uploads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"original_url" text NOT NULL,
	"date_add" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "document_upload_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"content_sha256" text,
	"size_bytes" integer,
	"format" "document_format",
	"page_count" integer,
	"file" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "document_uploads_original_url_key" ON "document_uploads" USING btree ("original_url");