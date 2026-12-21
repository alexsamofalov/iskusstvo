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
import { paintings } from './paintings.js';

/**
 * What an AI run saved for an artist or a painting, as it sent it: the record that tells AI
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
    check(
      'enrichments_one_owner_check',
      sql`(${t.artistId} IS NULL) <> (${t.paintingId} IS NULL)`,
    ),
  ],
);

export type Enrichment = typeof enrichments.$inferSelect;
