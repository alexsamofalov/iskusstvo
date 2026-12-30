import { sql } from 'drizzle-orm';

/**
 * Many tracks still carry the name of the file they came from ("06 27 OCTOBRE 2018.mp3",
 * "NEW01_T271", "Side B", "Track 106"): a salon shows only titles that read like a work's name.
 */
const CLEAN_TITLE = String.raw`[_~,]|\.(mp3|ogg|flac|wav)|^[0-9]|\(rec\.|Side [AB]|[A-Z]{4,}| - .* - |[A-Za-z][0-9]{3,}|^[Tt]rack ?[0-9]+$`;

/**
 * The kinds the site picks works of (the salon, the feed for you), with what makes one ready to
 * show: as `w`, its table, its credits and moods links and the column naming it there; its
 * translations (`names`, with the work's name in `title`) and the artists' rank for the kind. Every pick is also
 * enriched (`w.enriched_at IS NOT NULL`), so it has a text about it.
 */
export const SHOWN = {
  painting: {
    table: sql.raw('paintings'),
    credits: sql.raw('painting_artists'),
    moods: sql.raw('painting_moods'),
    owner: sql.raw('painting_id'),
    names: sql.raw('painting_translations'),
    title: sql.raw('name'),
    rank: sql.raw('top_rank'),
    // Shown as a picture: its image must be ready.
    ready: sql`EXISTS (SELECT 1 FROM image_uploads i WHERE i.id = w.image_id AND i.status = 'ready')`,
  },
  track: {
    table: sql.raw('music_tracks'),
    credits: sql.raw('music_track_artists'),
    moods: sql.raw('music_track_moods'),
    owner: sql.raw('track_id'),
    names: sql.raw('music_track_translations'),
    title: sql.raw('title'),
    rank: sql.raw('composer_rank'),
    ready: sql`EXISTS (SELECT 1 FROM audio_uploads a WHERE a.id = w.audio_id AND a.status = 'ready')
      AND NOT EXISTS (SELECT 1 FROM music_track_translations t
        WHERE t.track_id = w.id AND t.locale = 'en' AND t.title ~ ${CLEAN_TITLE})`,
  },
  poem: {
    table: sql.raw('poems'),
    credits: sql.raw('poem_artists'),
    moods: sql.raw('poem_moods'),
    owner: sql.raw('poem_id'),
    names: sql.raw('poem_translations'),
    title: sql.raw('title'),
    rank: sql.raw('writer_rank'),
    // Quoted on the page: it needs a text, and a short one fits.
    ready: sql`EXISTS (SELECT 1 FROM poem_texts t WHERE t.poem_id = w.id AND length(t.text) BETWEEN 1 AND 4000)`,
  },
  novel: {
    table: sql.raw('novels'),
    credits: sql.raw('novel_artists'),
    moods: sql.raw('novel_moods'),
    owner: sql.raw('novel_id'),
    names: sql.raw('novel_translations'),
    title: sql.raw('title'),
    rank: sql.raw('writer_rank'),
    // Read in the app: one of its books (not withdrawn) must have a ready epub.
    ready: sql`EXISTS (
      SELECT 1 FROM book_novels bn JOIN books b ON b.id = bn.book_id
      JOIN document_uploads d ON d.id = b.document_id
      WHERE bn.novel_id = w.id AND d.status = 'ready' AND d.format = 'epub'
        AND b.withdrawn_reason IS NULL)`,
  },
} as const;

export type SalonKind = keyof typeof SHOWN;
