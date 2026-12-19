-- Hand-written rename: art_types held what an artist does (painter, writer…); it becomes
-- professions, freeing art_types for kinds of art (painting, novel, music…). Rows are kept.
ALTER TABLE "art_types" RENAME TO "professions";--> statement-breakpoint
ALTER TABLE "professions" RENAME CONSTRAINT "art_types_pkey" TO "professions_pkey";--> statement-breakpoint
ALTER INDEX "art_types_slug_key" RENAME TO "professions_slug_key";--> statement-breakpoint
ALTER TABLE "professions" RENAME CONSTRAINT "art_types_names_en_check" TO "professions_names_en_check";--> statement-breakpoint
ALTER TABLE "artist_art_types" RENAME TO "artist_professions";--> statement-breakpoint
ALTER TABLE "artist_professions" RENAME COLUMN "art_type_id" TO "profession_id";--> statement-breakpoint
ALTER TABLE "artist_professions" RENAME CONSTRAINT "artist_art_types_artist_id_art_type_id_pk" TO "artist_professions_artist_id_profession_id_pk";--> statement-breakpoint
ALTER INDEX "artist_art_types_art_type_id_idx" RENAME TO "artist_professions_profession_id_idx";--> statement-breakpoint
ALTER TABLE "artist_professions" RENAME CONSTRAINT "artist_art_types_art_type_id_art_types_id_fk" TO "artist_professions_profession_id_professions_id_fk";--> statement-breakpoint
ALTER TABLE "artist_professions" RENAME CONSTRAINT "artist_art_types_artist_id_artists_id_fk" TO "artist_professions_artist_id_artists_id_fk";
