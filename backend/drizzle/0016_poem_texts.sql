CREATE TABLE "poem_texts" (
	"poem_id" uuid NOT NULL,
	"language_code" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poem_texts_poem_id_language_code_pk" PRIMARY KEY("poem_id","language_code"),
	CONSTRAINT "poem_texts_text_check" CHECK (btrim("poem_texts"."text") <> '')
);
--> statement-breakpoint
ALTER TABLE "poem_texts" ADD CONSTRAINT "poem_texts_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_texts" ADD CONSTRAINT "poem_texts_language_code_languages_code_fk" FOREIGN KEY ("language_code") REFERENCES "public"."languages"("code") ON DELETE no action ON UPDATE no action;