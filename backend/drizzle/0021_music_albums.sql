CREATE TABLE "music_album_sources" (
	"album_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "music_album_sources_source_check" CHECK ("music_album_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
CREATE TABLE "music_album_translations" (
	"album_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	CONSTRAINT "music_album_translations_album_id_locale_pk" PRIMARY KEY("album_id","locale")
);
--> statement-breakpoint
CREATE TABLE "music_albums" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"year_from" smallint,
	"year_to" smallint,
	"year_circa" boolean DEFAULT false NOT NULL,
	"image_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "music_albums_years_check" CHECK (("music_albums"."year_from" IS NULL) = ("music_albums"."year_to" IS NULL) AND ("music_albums"."year_to" IS NULL OR "music_albums"."year_to" >= "music_albums"."year_from"))
);
--> statement-breakpoint
CREATE TABLE "music_track_sources" (
	"track_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "music_track_sources_source_check" CHECK ("music_track_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "composer_rank" integer;--> statement-breakpoint
ALTER TABLE "music_tracks" ADD COLUMN "album_id" uuid;--> statement-breakpoint
ALTER TABLE "music_tracks" ADD COLUMN "album_position" smallint;--> statement-breakpoint
ALTER TABLE "music_album_sources" ADD CONSTRAINT "music_album_sources_album_id_music_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."music_albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_album_translations" ADD CONSTRAINT "music_album_translations_album_id_music_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."music_albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_album_translations" ADD CONSTRAINT "music_album_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_albums" ADD CONSTRAINT "music_albums_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_sources" ADD CONSTRAINT "music_track_sources_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "music_album_sources_source_external_id_key" ON "music_album_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "music_album_sources_album_id_idx" ON "music_album_sources" USING btree ("album_id");--> statement-breakpoint
CREATE UNIQUE INDEX "music_albums_slug_key" ON "music_albums" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "music_albums_years_idx" ON "music_albums" USING btree ("year_from","year_to");--> statement-breakpoint
CREATE UNIQUE INDEX "music_track_sources_source_external_id_key" ON "music_track_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "music_track_sources_track_id_idx" ON "music_track_sources" USING btree ("track_id");--> statement-breakpoint
ALTER TABLE "music_tracks" ADD CONSTRAINT "music_tracks_album_id_music_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."music_albums"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "artists_composer_rank_idx" ON "artists" USING btree ("composer_rank");--> statement-breakpoint
CREATE INDEX "music_tracks_album_id_idx" ON "music_tracks" USING btree ("album_id","album_position");--> statement-breakpoint
ALTER TABLE "music_tracks" ADD CONSTRAINT "music_tracks_album_position_check" CHECK ("music_tracks"."album_position" > 0);