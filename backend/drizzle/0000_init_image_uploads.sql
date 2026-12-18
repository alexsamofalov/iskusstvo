CREATE TYPE "public"."image_upload_status" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "image_uploads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"original_url" text NOT NULL,
	"date_add" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "image_upload_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"width" integer,
	"height" integer,
	"ratio" double precision,
	"raw_image" text,
	"image" text,
	"image_social" text,
	"desktop_thumb" text,
	"mobile_thumb" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "image_uploads_original_url_key" ON "image_uploads" USING btree ("original_url");