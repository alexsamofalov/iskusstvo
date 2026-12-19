CREATE TABLE "book_artists" (
	"book_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "book_artists_book_id_artist_id_pk" PRIMARY KEY("book_id","artist_id")
);
--> statement-breakpoint
CREATE TABLE "book_novels" (
	"book_id" uuid NOT NULL,
	"novel_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	"page_start" integer,
	"page_end" integer,
	CONSTRAINT "book_novels_book_id_novel_id_pk" PRIMARY KEY("book_id","novel_id"),
	CONSTRAINT "book_novels_pages_check" CHECK (("book_novels"."page_start" IS NULL) = ("book_novels"."page_end" IS NULL) AND ("book_novels"."page_start" IS NULL OR ("book_novels"."page_start" >= 1 AND "book_novels"."page_end" >= "book_novels"."page_start")))
);
--> statement-breakpoint
CREATE TABLE "book_poems" (
	"book_id" uuid NOT NULL,
	"poem_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	"page_start" integer,
	"page_end" integer,
	CONSTRAINT "book_poems_book_id_poem_id_pk" PRIMARY KEY("book_id","poem_id"),
	CONSTRAINT "book_poems_pages_check" CHECK (("book_poems"."page_start" IS NULL) = ("book_poems"."page_end" IS NULL) AND ("book_poems"."page_start" IS NULL OR ("book_poems"."page_start" >= 1 AND "book_poems"."page_end" >= "book_poems"."page_start")))
);
--> statement-breakpoint
CREATE TABLE "books" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"language_code" text NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"description" text,
	"publisher" text,
	"isbn" text,
	"year_from" smallint,
	"year_to" smallint,
	"year_circa" boolean DEFAULT false NOT NULL,
	"document_id" uuid,
	"image_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "books_years_check" CHECK (("books"."year_from" IS NULL) = ("books"."year_to" IS NULL) AND ("books"."year_to" IS NULL OR "books"."year_to" >= "books"."year_from"))
);
--> statement-breakpoint
ALTER TABLE "book_artists" ADD CONSTRAINT "book_artists_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_artists" ADD CONSTRAINT "book_artists_artist_id_artists_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_novels" ADD CONSTRAINT "book_novels_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_novels" ADD CONSTRAINT "book_novels_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_poems" ADD CONSTRAINT "book_poems_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_poems" ADD CONSTRAINT "book_poems_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_document_id_document_uploads_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "books" ADD CONSTRAINT "books_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_artists_artist_id_idx" ON "book_artists" USING btree ("artist_id");--> statement-breakpoint
CREATE INDEX "book_novels_novel_id_idx" ON "book_novels" USING btree ("novel_id");--> statement-breakpoint
CREATE INDEX "book_poems_poem_id_idx" ON "book_poems" USING btree ("poem_id");--> statement-breakpoint
CREATE UNIQUE INDEX "books_slug_key" ON "books" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "books_isbn_key" ON "books" USING btree ("isbn");--> statement-breakpoint
CREATE UNIQUE INDEX "books_document_id_key" ON "books" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "books_language_code_idx" ON "books" USING btree ("language_code");--> statement-breakpoint
CREATE INDEX "books_years_idx" ON "books" USING btree ("year_from","year_to");