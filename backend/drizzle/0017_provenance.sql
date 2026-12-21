CREATE TABLE "museums" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	"country_id" uuid,
	"wikidata_id" text,
	CONSTRAINT "museums_names_en_check" CHECK ("museums"."names" ? 'en'),
	CONSTRAINT "museums_wikidata_id_check" CHECK ("museums"."wikidata_id" ~ '^Q[1-9][0-9]*$')
);
--> statement-breakpoint
CREATE TABLE "artist_relations" (
	"artist_id" uuid NOT NULL,
	"related_artist_id" uuid NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "artist_relations_artist_id_related_artist_id_kind_pk" PRIMARY KEY("artist_id","related_artist_id","kind"),
	CONSTRAINT "artist_relations_kind_check" CHECK ("artist_relations"."kind" IN ('teacher', 'influence')),
	CONSTRAINT "artist_relations_not_self_check" CHECK ("artist_relations"."artist_id" <> "artist_relations"."related_artist_id")
);
--> statement-breakpoint
CREATE TABLE "artist_sources" (
	"artist_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artist_sources_source_check" CHECK ("artist_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
CREATE TABLE "painting_sources" (
	"painting_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "painting_sources_source_check" CHECK ("painting_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "license" text;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "credit" text;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD COLUMN "source_page_url" text;--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "keywords" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "moods" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "professions" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "styles" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "painting_translations" ADD COLUMN "medium" text;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "width_cm" double precision;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "height_cm" double precision;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "museum_id" uuid;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "inventory_number" text;--> statement-breakpoint
ALTER TABLE "paintings" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "museums" ADD CONSTRAINT "museums_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_relations" ADD CONSTRAINT "artist_relations_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_relations" ADD CONSTRAINT "artist_relations_related_artist_id_artists_id_fk" FOREIGN KEY ("related_artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_sources" ADD CONSTRAINT "artist_sources_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_sources" ADD CONSTRAINT "painting_sources_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "museums_slug_key" ON "museums" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "museums_country_id_idx" ON "museums" USING btree ("country_id");--> statement-breakpoint
CREATE UNIQUE INDEX "museums_wikidata_id_key" ON "museums" USING btree ("wikidata_id");--> statement-breakpoint
CREATE INDEX "artist_relations_related_artist_id_idx" ON "artist_relations" USING btree ("related_artist_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artist_sources_source_external_id_key" ON "artist_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "artist_sources_artist_id_idx" ON "artist_sources" USING btree ("artist_id");--> statement-breakpoint
CREATE UNIQUE INDEX "painting_sources_source_external_id_key" ON "painting_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "painting_sources_painting_id_idx" ON "painting_sources" USING btree ("painting_id");--> statement-breakpoint
ALTER TABLE "paintings" ADD CONSTRAINT "paintings_museum_id_museums_id_fk" FOREIGN KEY ("museum_id") REFERENCES "public"."museums"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "countries_wikidata_id_key" ON "countries" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "keywords_wikidata_id_key" ON "keywords" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "moods_wikidata_id_key" ON "moods" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "professions_wikidata_id_key" ON "professions" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "styles_wikidata_id_key" ON "styles" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artists_wikidata_id_key" ON "artists" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "paintings_wikidata_id_key" ON "paintings" USING btree ("wikidata_id");--> statement-breakpoint
CREATE INDEX "paintings_museum_id_idx" ON "paintings" USING btree ("museum_id");--> statement-breakpoint
ALTER TABLE "image_uploads" ADD CONSTRAINT "image_uploads_license_check" CHECK ("image_uploads"."license" IN ('pd', 'cc0'));--> statement-breakpoint
ALTER TABLE "countries" ADD CONSTRAINT "countries_wikidata_id_check" CHECK ("countries"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "keywords" ADD CONSTRAINT "keywords_wikidata_id_check" CHECK ("keywords"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "moods" ADD CONSTRAINT "moods_wikidata_id_check" CHECK ("moods"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "professions" ADD CONSTRAINT "professions_wikidata_id_check" CHECK ("professions"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "styles" ADD CONSTRAINT "styles_wikidata_id_check" CHECK ("styles"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "artists" ADD CONSTRAINT "artists_wikidata_id_check" CHECK ("artists"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "paintings" ADD CONSTRAINT "paintings_wikidata_id_check" CHECK ("paintings"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "paintings" ADD CONSTRAINT "paintings_size_check" CHECK (("paintings"."width_cm" IS NULL OR "paintings"."width_cm" > 0) AND ("paintings"."height_cm" IS NULL OR "paintings"."height_cm" > 0));