CREATE TABLE "moods" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"names" jsonb NOT NULL,
	CONSTRAINT "moods_names_en_check" CHECK ("moods"."names" ? 'en')
);
--> statement-breakpoint
CREATE TABLE "painting_moods" (
	"painting_id" uuid NOT NULL,
	"mood_id" uuid NOT NULL,
	CONSTRAINT "painting_moods_painting_id_mood_id_pk" PRIMARY KEY("painting_id","mood_id")
);
--> statement-breakpoint
CREATE TABLE "music_track_moods" (
	"track_id" uuid NOT NULL,
	"mood_id" uuid NOT NULL,
	CONSTRAINT "music_track_moods_track_id_mood_id_pk" PRIMARY KEY("track_id","mood_id")
);
--> statement-breakpoint
CREATE TABLE "novel_moods" (
	"novel_id" uuid NOT NULL,
	"mood_id" uuid NOT NULL,
	CONSTRAINT "novel_moods_novel_id_mood_id_pk" PRIMARY KEY("novel_id","mood_id")
);
--> statement-breakpoint
CREATE TABLE "poem_moods" (
	"poem_id" uuid NOT NULL,
	"mood_id" uuid NOT NULL,
	CONSTRAINT "poem_moods_poem_id_mood_id_pk" PRIMARY KEY("poem_id","mood_id")
);
--> statement-breakpoint
ALTER TABLE "painting_moods" ADD CONSTRAINT "painting_moods_painting_id_paintings_id_fk" FOREIGN KEY ("painting_id") REFERENCES "public"."paintings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "painting_moods" ADD CONSTRAINT "painting_moods_mood_id_moods_id_fk" FOREIGN KEY ("mood_id") REFERENCES "public"."moods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_moods" ADD CONSTRAINT "music_track_moods_track_id_music_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."music_tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "music_track_moods" ADD CONSTRAINT "music_track_moods_mood_id_moods_id_fk" FOREIGN KEY ("mood_id") REFERENCES "public"."moods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_moods" ADD CONSTRAINT "novel_moods_novel_id_novels_id_fk" FOREIGN KEY ("novel_id") REFERENCES "public"."novels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "novel_moods" ADD CONSTRAINT "novel_moods_mood_id_moods_id_fk" FOREIGN KEY ("mood_id") REFERENCES "public"."moods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_moods" ADD CONSTRAINT "poem_moods_poem_id_poems_id_fk" FOREIGN KEY ("poem_id") REFERENCES "public"."poems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poem_moods" ADD CONSTRAINT "poem_moods_mood_id_moods_id_fk" FOREIGN KEY ("mood_id") REFERENCES "public"."moods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "moods_slug_key" ON "moods" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "painting_moods_mood_id_idx" ON "painting_moods" USING btree ("mood_id");--> statement-breakpoint
CREATE INDEX "music_track_moods_mood_id_idx" ON "music_track_moods" USING btree ("mood_id");--> statement-breakpoint
CREATE INDEX "novel_moods_mood_id_idx" ON "novel_moods" USING btree ("mood_id");--> statement-breakpoint
CREATE INDEX "poem_moods_mood_id_idx" ON "poem_moods" USING btree ("mood_id");