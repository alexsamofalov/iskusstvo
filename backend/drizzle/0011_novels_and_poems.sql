CREATE TABLE "novel_artists" (
	"novel_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "novel_artists_novel_id_artist_id_pk" PRIMARY KEY("novel_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "novel_keywords" (
	"novel_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	"weight" smallint DEFAULT 1 NOT NULL,
	CONSTRAINT "novel_keywords_novel_id_keyword_id_pk" PRIMARY KEY("novel_id","keyword_id"),
	CONSTRAINT "novel_keywords_weight_check" CHECK ("novel_keywords"."weight" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "novel_styles" (
	"novel_id" uuid NOT NULL,
	"style_id" uuid NOT NULL,
	CONSTRAINT "novel_styles_novel_id_style_id_pk" PRIMARY KEY("novel_id","style_id")
);
--> statement-breakpoint
CREATE TABLE "novel_translations" (
	"novel_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	CONSTRAINT "novel_translations_novel_id_locale_pk" PRIMARY KEY("novel_id","locale")
);
--> statement-breakpoint
CREATE TABLE "novels" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"language_code" text NOT NULL,
	"year_from" smallint,
	"year_to" smallint,
	"year_circa" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "novels_years_check" CHECK (("novels"."year_from" IS NULL) = ("novels"."year_to" IS NULL) AND ("novels"."year_to" IS NULL OR "novels"."year_to" >= "novels"."year_from"))
);
--> statement-breakpoint
CREATE TABLE "poem_artists" (
	"poem_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "poem_artists_poem_id_artist_id_pk" PRIMARY KEY("poem_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "poem_keywords" (
	"poem_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	"weight" smallint DEFAULT 1 NOT NULL,
	CONSTRAINT "poem_keywords_poem_id_keyword_id_pk" PRIMARY KEY("poem_id","keyword_id"),
	CONSTRAINT "poem_keywords_weight_check" CHECK ("poem_keywords"."weight" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "poem_styles" (
	"poem_id" uuid NOT NULL,
	"style_id" uuid NOT NULL,
	CONSTRAINT "poem_styles_poem_id_style_id_pk" PRIMARY KEY("poem_id","style_id")
);
--> statement-breakpoint
CREATE TABLE "poem_translations" (
	"poem_id" uuid NOT NULL,
	"locale" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	CONSTRAINT "poem_translations_poem_id_locale_pk" PRIMARY KEY("poem_id","locale")
);
--> statement-breakpoint
CREATE TABLE "poems" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"language_code" text NOT NULL,
	"year_from" smallint,
	"year_to" smallint,
	"year_circa" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poems_years_check" CHECK (("poems"."year_from" IS NULL) = ("poems"."year_to" IS NULL) AND ("poems"."year_to" IS NULL OR "poems"."year_to" >= "poems"."year_from"))
);
--> statement-breakpoint
ALTER TABLE "novel_artists" ADD CONSTRAINT "novel_artists_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_artists" ADD CONSTRAINT "novel_artists_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_keywords" ADD CONSTRAINT "novel_keywords_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_keywords" ADD CONSTRAINT "novel_keywords_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_styles" ADD CONSTRAINT "novel_styles_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_styles" ADD CONSTRAINT "novel_styles_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_translations" ADD CONSTRAINT "novel_translations_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_translations" ADD CONSTRAINT "novel_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novels" ADD CONSTRAINT "novels_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_artists" ADD CONSTRAINT "poem_artists_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_artists" ADD CONSTRAINT "poem_artists_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_keywords" ADD CONSTRAINT "poem_keywords_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_keywords" ADD CONSTRAINT "poem_keywords_keyword_id_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."keywords"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_styles" ADD CONSTRAINT "poem_styles_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_styles" ADD CONSTRAINT "poem_styles_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_translations" ADD CONSTRAINT "poem_translations_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_translations" ADD CONSTRAINT "poem_translations_locale_languages_code_fk" FOREIGN KEY ("locale") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poems" ADD CONSTRAINT "poems_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "novel_artists_artist_id_idx" ON "novel_artists" USING btree ("artist_id");--> statement-breakpoint
CREATE INDEX "novel_keywords_keyword_id_idx" ON "novel_keywords" USING btree ("keyword_id");--> statement-breakpoint
CREATE INDEX "novel_styles_style_id_idx" ON "novel_styles" USING btree ("style_id");--> statement-breakpoint
CREATE UNIQUE INDEX "novels_slug_key" ON "novels" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "novels_language_code_idx" ON "novels" USING btree ("language_code");--> statement-breakpoint
CREATE INDEX "novels_years_idx" ON "novels" USING btree ("year_from","year_to");--> statement-breakpoint
CREATE INDEX "poem_artists_artist_id_idx" ON "poem_artists" USING btree ("artist_id");--> statement-breakpoint
CREATE INDEX "poem_keywords_keyword_id_idx" ON "poem_keywords" USING btree ("keyword_id");--> statement-breakpoint
CREATE INDEX "poem_styles_style_id_idx" ON "poem_styles" USING btree ("style_id");--> statement-breakpoint
CREATE UNIQUE INDEX "poems_slug_key" ON "poems" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "poems_language_code_idx" ON "poems" USING btree ("language_code");--> statement-breakpoint
CREATE INDEX "poems_years_idx" ON "poems" USING btree ("year_from","year_to");