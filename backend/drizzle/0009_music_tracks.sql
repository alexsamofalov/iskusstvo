CREATE TABLE "music_genres" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "music_genres_names_en_check" CHECK ("music_genres"."names" ? 'en')
);
--> statement-breakpoint
CREATE TABLE "music_track_artists" (
	"track_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "music_track_artists_track_id_artist_id_pk" PRIMARY KEY("track_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "music_track_genres" (
	"track_id" uuid NOT NULL,
	"genre_id" uuid NOT NULL,
	CONSTRAINT "music_track_genres_track_id_genre_id_pk" PRIMARY KEY("track_id","genre_id")
);
--> statement-breakpoint
CREATE TABLE "music_track_keywords" (
	"track_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	"weight" smallint DEFAULT 1 NOT NULL,
	CONSTRAINT "music_track_keywords_track_id_keyword_id_pk" PRIMARY KEY("track_id","keyword_id"),
	CONSTRAINT "music_track_keywords_weight_check" CHECK ("music_track_keywords"."weight" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "music_track_languages" (
	"track_id" uuid NOT NULL,
	"language_code" text NOT NULL,
	CONSTRAINT "music_track_languages_track_id_language_code_pk" PRIMARY KEY("track_id","language_code")
);
--> statement-breakpoint
CREATE TABLE "music_track_styles" (
	"track_id" uuid NOT NULL,
	"style_id" uuid NOT NULL,
	CONSTRAINT "music_track_styles_track_id_style_id_pk" PRIMARY KEY("track_id","style_id")
);
--> statement-breakpoint
CREATE TABLE "music_track_translations" (
	"track_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"lyrics" text,
	CONSTRAINT "music_track_translations_track_id_locale_pk" PRIMARY KEY("track_id","locale")
);
--> statement-breakpoint
CREATE TABLE "music_tracks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"year_from" smallint,
	"year_to" smallint,
	"year_circa" boolean DEFAULT false NOT NULL,
	"audio_id" uuid,
	"image_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "music_tracks_years_check" CHECK (("music_tracks"."year_from" IS NULL) = ("music_tracks"."year_to" IS NULL) AND ("music_tracks"."year_to" IS NULL OR "music_tracks"."year_to" >= "music_tracks"."year_from"))
);
--> statement-breakpoint
ALTER TABLE "music_track_artists" ADD CONSTRAINT "music_track_artists_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_artists" ADD CONSTRAINT "music_track_artists_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_genres" ADD CONSTRAINT "music_track_genres_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_genres" ADD CONSTRAINT "music_track_genres_genre_id_music_genres_id_fk" FOREIGN KEY ("genre_id") REFERENCES "public"."music_genres"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_keywords" ADD CONSTRAINT "music_track_keywords_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_keywords" ADD CONSTRAINT "music_track_keywords_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_languages" ADD CONSTRAINT "music_track_languages_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_languages" ADD CONSTRAINT "music_track_languages_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_styles" ADD CONSTRAINT "music_track_styles_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_styles" ADD CONSTRAINT "music_track_styles_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_translations" ADD CONSTRAINT "music_track_translations_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_translations" ADD CONSTRAINT "music_track_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_tracks" ADD CONSTRAINT "music_tracks_audio_id_audio_uploads_id_fk" FOREIGN KEY ("audio_id") REFERENCES "public"."audio_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_tracks" ADD CONSTRAINT "music_tracks_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "music_genres_slug_key" ON "music_genres" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "music_track_artists_artist_id_idx" ON "music_track_artists" USING btree ("artist_id");--> statement-breakpoint
CREATE INDEX "music_track_genres_genre_id_idx" ON "music_track_genres" USING btree ("genre_id");--> statement-breakpoint
CREATE INDEX "music_track_keywords_keyword_id_idx" ON "music_track_keywords" USING btree ("keyword_id");--> statement-breakpoint
CREATE INDEX "music_track_languages_language_code_idx" ON "music_track_languages" USING btree ("language_code");--> statement-breakpoint
CREATE INDEX "music_track_styles_style_id_idx" ON "music_track_styles" USING btree ("style_id");--> statement-breakpoint
CREATE UNIQUE INDEX "music_tracks_slug_key" ON "music_tracks" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "music_tracks_audio_id_key" ON "music_tracks" USING btree ("audio_id");--> statement-breakpoint
CREATE INDEX "music_tracks_years_idx" ON "music_tracks" USING btree ("year_from","year_to");