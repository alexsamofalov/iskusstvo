CREATE TYPE "public"."audio_upload_status" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "audio_uploads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"original_url" text NOT NULL,
	"date_add" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "audio_upload_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"content_sha256" text,
	"size_bytes" integer,
	"duration_ms" integer,
	"bitrate" integer,
	"sample_rate" integer,
	"channels" smallint,
	"audio" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "audio_uploads_original_url_key" ON "audio_uploads" USING btree ("original_url");