CREATE TABLE "novel_sources" (
	"novel_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "novel_sources_source_check" CHECK ("novel_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
CREATE TABLE "poem_sources" (
	"poem_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poem_sources_source_check" CHECK ("poem_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
CREATE TABLE "book_sources" (
	"book_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_sources_source_check" CHECK ("book_sources"."source" ~ '^[a-z][a-z0-9-]*$')
);
--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "writer_rank" integer;--> statement-breakpoint
ALTER TABLE "novels" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "poems" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "novel_sources" ADD CONSTRAINT "novel_sources_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_sources" ADD CONSTRAINT "poem_sources_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_sources" ADD CONSTRAINT "book_sources_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "novel_sources_source_external_id_key" ON "novel_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "novel_sources_novel_id_idx" ON "novel_sources" USING btree ("novel_id");--> statement-breakpoint
CREATE UNIQUE INDEX "poem_sources_source_external_id_key" ON "poem_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "poem_sources_poem_id_idx" ON "poem_sources" USING btree ("poem_id");--> statement-breakpoint
CREATE UNIQUE INDEX "book_sources_source_external_id_key" ON "book_sources" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "book_sources_book_id_idx" ON "book_sources" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "artists_writer_rank_idx" ON "artists" USING btree ("writer_rank");--> statement-breakpoint
CREATE UNIQUE INDEX "novels_wikidata_id_key" ON "novels" USING btree ("wikidata_id");--> statement-breakpoint
CREATE UNIQUE INDEX "poems_wikidata_id_key" ON "poems" USING btree ("wikidata_id");--> statement-breakpoint
ALTER TABLE "novels" ADD CONSTRAINT "novels_wikidata_id_check" CHECK ("novels"."wikidata_id" ~ '^Q[1-9][0-9]*$');--> statement-breakpoint
ALTER TABLE "poems" ADD CONSTRAINT "poems_wikidata_id_check" CHECK ("poems"."wikidata_id" ~ '^Q[1-9][0-9]*$');