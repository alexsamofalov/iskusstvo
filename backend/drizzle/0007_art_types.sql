CREATE TABLE "art_types" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "art_types_names_en_check" CHECK ("art_types"."names" ? 'en')
);
--> statement-breakpoint
CREATE TABLE "style_art_types" (
	"style_id" uuid NOT NULL,
	"art_type_id" uuid NOT NULL,
	CONSTRAINT "style_art_types_style_id_art_type_id_pk" PRIMARY KEY("style_id","art_type_id")
);
--> statement-breakpoint
ALTER TABLE "style_art_types" ADD CONSTRAINT "style_art_types_style_id_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."styles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "style_art_types" ADD CONSTRAINT "style_art_types_art_type_id_art_types_id_fk" FOREIGN KEY ("art_type_id") REFERENCES "public"."art_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "art_types_slug_key" ON "art_types" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "style_art_types_art_type_id_idx" ON "style_art_types" USING btree ("art_type_id");