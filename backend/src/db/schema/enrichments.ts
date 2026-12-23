import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { id } from './columns.js';
import { artists } from './artists.js';
import { novels, poems } from './literature.js';
import { musicTracks } from './music.js';
import { paintings } from './paintings.js';

/**
 * What an AI run saved for an artist, a painting, a novel, a poem or a music track, as it sent it: the record that tells AI
 * additions from scraped data (to review them, or take them out), and an AI-written text from
 * one a person wrote, which enrichment never overwrites. One row per save; deleting the owner
 * deletes its rows.
 */
export const enrichments = pgTable(
  'enrichments',
  {
    id: id(),
    artistId: uuid('artist_id').references(() => artists.id, {
      onDelete: 'cascade',
    }),
    paintingId: uuid('painting_id').references(() => paintings.id, {
      onDelete: 'cascade',
    }),
    novelId: uuid('novel_id').references(() => novels.id, {
      onDelete: 'cascade',
    }),
    poemId: uuid('poem_id').references(() => poems.id, {
      onDelete: 'cascade',
    }),
    trackId: uuid('track_id').references(() => musicTracks.id, {
      onDelete: 'cascade',
    }),
    /** Who wrote it: "claude". */
    agent: text('agent').notNull(),
    /** The saved payload, as validated. */
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('enrichments_artist_id_idx').on(t.artistId),
    index('enrichments_painting_id_idx').on(t.paintingId),
    index('enrichments_novel_id_idx').on(t.novelId),
    index('enrichments_poem_id_idx').on(t.poemId),
    index('enrichments_track_id_idx').on(t.trackId),
    check(
      'enrichments_one_owner_check',
      sql`num_nonnulls(${t.artistId}, ${t.paintingId}, ${t.novelId}, ${t.poemId}, ${t.trackId}) = 1`,
    ),
  ],
);

export type Enrichment = typeof enrichments.$inferSelect;
