CREATE TABLE "art_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "art_types_names_en_check" CHECK ("art_types"."names" ? 'en')
);
--> statement-breakpoint
CREATE TABLE "artist_art_types" (
	"artist_id" uuid NOT NULL,
	"art_type_id" uuid NOT NULL,
	CONSTRAINT "artist_art_types_artist_id_art_type_id_pk" PRIMARY KEY("artist_id","art_type_id")
);
--> statement-breakpoint
CREATE TABLE "artist_countries" (
	"artist_id" uuid NOT NULL,
	"country_id" uuid NOT NULL,
	CONSTRAINT "artist_countries_artist_id_country_id_pk" PRIMARY KEY("artist_id","country_id")
);
--> statement-breakpoint
CREATE TABLE "artist_images" (
	"artist_id" uuid NOT NULL,
	"image_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "artist_images_artist_id_image_id_pk" PRIMARY KEY("artist_id","image_id")
);
--> statement-breakpoint
CREATE TABLE "artist_keywords" (
	"artist_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	CONSTRAINT "artist_keywords_artist_id_keyword_id_pk" PRIMARY KEY("artist_id","keyword_id")
);
--> statement-breakpoint
CREATE TABLE "artist_languages" (
	"artist_id" uuid NOT NULL,
	"language_code" text NOT NULL,
	CONSTRAINT "artist_languages_artist_id_language_code_pk" PRIMARY KEY("artist_id","language_code")
);
--> statement-breakpoint
CREATE TABLE "artist_styles" (
	"artist_id" uuid NOT NULL,
	"style_id" uuid NOT NULL,
	CONSTRAINT "artist_styles_artist_id_style_id_pk" PRIMARY KEY("artist_id","style_id")
);
--> statement-breakpoint
CREATE TABLE "artist_translations" (
	"artist_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"name" text NOT NULL,
	"biography" text,
	CONSTRAINT "artist_translations_artist_id_locale_pk" PRIMARY KEY("artist_id","locale")
);
--> statement-breakpoint
CREATE TABLE "artists" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"birth_year" smallint,
	"death_year" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artists_years_check" CHECK ("artists"."death_year" IS NULL OR "artists"."birth_year" IS NULL OR "artists"."death_year" >= "artists"."birth_year")
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"iso_code" char(2),
	"names" jsonb NOT NULL,
	CONSTRAINT "countries_names_en_check" CHECK ("countries"."names" ? 'en')
);
--> statement-breakpoint
CREATE TABLE "keywords" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "keywords_names_en_check" CHECK ("keywords"."names" ? 'en')
);
--> statement-breakpoint
CREATE TABLE "languages" (
	"code" text PRIMARY KEY NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "languages_names_en_check" CHECK ("languages"."names" ? 'en'),
	CONSTRAINT "languages_code_check" CHECK ("languages"."code" ~ '^[a-z]{2,3}$')
);
--> statement-breakpoint
CREATE TABLE "painting_artists" (
	"painting_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "painting_artists_painting_id_artist_id_pk" PRIMARY KEY("painting_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "painting_keywords" (
	"painting_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	CONSTRAINT "painting_keywords_painting_id_keyword_id_pk" PRIMARY KEY("painting_id","keyword_id")
);
--> statement-breakpoint
CREATE TABLE "painting_styles" (
	"painting_id" uuid NOT NULL,
	"style_id" uuid NOT NULL,
	CONSTRAINT "painting_styles_painting_id_style_id_pk" PRIMARY KEY("painting_id","style_id")
);
--> statement-breakpoint
CREATE TABLE "painting_translations" (
	"painting_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	CONSTRAINT "painting_translations_painting_id_locale_pk" PRIMARY KEY("painting_id","locale")
);
--> statement-breakpoint
CREATE TABLE "paintings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"year_from" smallint,
	"year_to" smallint,
	"year_circa" boolean DEFAULT false NOT NULL,
	"image_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paintings_years_check" CHECK (("paintings"."year_from" IS NULL) = ("paintings"."year_to" IS NULL) AND ("paintings"."year_to" IS NULL OR "paintings"."year_to" >= "paintings"."year_from"))
);
--> statement-breakpoint
CREATE TABLE "styles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "styles_names_en_check" CHECK ("styles"."names" ? 'en')
);
--> statement-breakpoint
ALTER TABLE "artist_art_types" ADD CONSTRAINT "artist_art_types_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_art_types" ADD CONSTRAINT "artist_art_types_art_type_id_art_types_id_fk" FOREIGN KEY ("art_type_id") REFERENCES "public"."art_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_countries" ADD CONSTRAINT "artist_countries_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_countries" ADD CONSTRAINT "artist_countries_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_images" ADD CONSTRAINT "artist_images_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_images" ADD CONSTRAINT "artist_images_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_keywords" ADD CONSTRAINT "artist_keywords_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_keywords" ADD CONSTRAINT "artist_keywords_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_languages" ADD CONSTRAINT "artist_languages_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_languages" ADD CONSTRAINT "artist_languages_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_styles" ADD CONSTRAINT "artist_styles_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_styles" ADD CONSTRAINT "artist_styles_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_translations" ADD CONSTRAINT "artist_translations_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_translations" ADD CONSTRAINT "artist_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_artists" ADD CONSTRAINT "painting_artists_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_artists" ADD CONSTRAINT "painting_artists_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_keywords" ADD CONSTRAINT "painting_keywords_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_keywords" ADD CONSTRAINT "painting_keywords_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_styles" ADD CONSTRAINT "painting_styles_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_styles" ADD CONSTRAINT "painting_styles_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_translations" ADD CONSTRAINT "painting_translations_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_translations" ADD CONSTRAINT "painting_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paintings" ADD CONSTRAINT "paintings_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "art_types_slug_key" ON "art_types" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "artist_art_types_art_type_id_idx" ON "artist_art_types" USING btree ("art_type_id");--> statement-breakpoint
CREATE INDEX "artist_countries_country_id_idx" ON "artist_countries" USING btree ("country_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artist_images_image_id_key" ON "artist_images" USING btree ("image_id");--> statement-breakpoint
CREATE INDEX "artist_keywords_keyword_id_idx" ON "artist_keywords" USING btree ("keyword_id");--> statement-breakpoint
CREATE INDEX "artist_languages_language_code_idx" ON "artist_languages" USING btree ("language_code");--> statement-breakpoint
CREATE INDEX "artist_styles_style_id_idx" ON "artist_styles" USING btree ("style_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artists_slug_key" ON "artists" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "countries_slug_key" ON "countries" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "countries_iso_code_key" ON "countries" USING btree ("iso_code");--> statement-breakpoint
CREATE UNIQUE INDEX "keywords_slug_key" ON "keywords" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "painting_artists_artist_id_idx" ON "painting_artists" USING btree ("artist_id");--> statement-breakpoint
CREATE INDEX "painting_keywords_keyword_id_idx" ON "painting_keywords" USING btree ("keyword_id");--> statement-breakpoint
CREATE INDEX "painting_styles_style_id_idx" ON "painting_styles" USING btree ("style_id");--> statement-breakpoint
CREATE UNIQUE INDEX "paintings_slug_key" ON "paintings" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "paintings_image_id_key" ON "paintings" USING btree ("image_id");--> statement-breakpoint
CREATE INDEX "paintings_years_idx" ON "paintings" USING btree ("year_from","year_to");--> statement-breakpoint
CREATE UNIQUE INDEX "styles_slug_key" ON "styles" USING btree ("slug");--> statement-breakpoint
-- English is the fallback locale every translation and label relies on: it always exists.
INSERT INTO "languages" ("code", "names") VALUES ('en', '{"en": "English", "ru": "Английский"}') ON CONFLICT DO NOTHING;
