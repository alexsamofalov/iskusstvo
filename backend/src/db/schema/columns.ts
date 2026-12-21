import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
  type PgColumn,
} from 'drizzle-orm/pg-core';

/**
 * Column and table helpers shared by every schema file. Nothing here names a table, so any
 * file can import it without a cycle.
 *
 * Translations:
 * - entities (artists, works) keep their names and long texts in *_translations tables, one
 *   row per (entity, locale): a new language is new rows, never a new column;
 * - lookups (languages, countries, professions, art types, styles, keywords, genres) keep
 *   their short labels in `names` jsonb, e.g. {"en": "Baroque", "ru": "Барокко"}.
 * English (`en`) is the required fallback in both.
 */

/** Labels by locale; `en` is always present (checked by the database). */
export type Names = Record<string, string> & { en: string };

// uuidv7: time-ordered, so listings page by id alone (newest first) on the primary key.
export const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
export const names = () => jsonb('names').$type<Names>().notNull();
export const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
export const hasEnglishName = (table: string, column: PgColumn) =>
  check(`${table}_names_en_check`, sql`${column} ? 'en'`);

/**
 * A Wikidata item id (Q42): the key that merges what several sources say about one painter,
 * painting, country or style. Null for rows made by hand.
 */
export const wikidataId = () => text('wikidata_id');
/** Unique when set, and shaped like an item id. */
export const wikidataRules = (table: string, column: PgColumn) => [
  uniqueIndex(`${table}_wikidata_id_key`).on(column),
  check(`${table}_wikidata_id_check`, sql`${column} ~ '^Q[1-9][0-9]*$'`),
];

/**
 * Where an owner's data came from: one row per record of a source (a Wikidata item, a Met
 * object, a Wikipedia article as `en:Title`…). (source, external id) is unique, so a record
 * always lands on the same owner however often it is fetched. Deleting the owner deletes them.
 */
export function sources<const T extends string>(
  table: T,
  owner: { column: string; ref: () => AnyPgColumn },
) {
  return pgTable(
    table,
    {
      ownerId: uuid(owner.column)
        .notNull()
        .references(owner.ref, { onDelete: 'cascade' }),
      /** wikidata, wikipedia, met, artic, cleveland, rijksmuseum, nga, claude… */
      source: text('source').notNull(),
      externalId: text('external_id').notNull(),
      /** The record's page, for people. */
      url: text('url'),
      fetchedAt: timestamp('fetched_at', { withTimezone: true })
        .notNull()
        .defaultNow(),
    },
    (t) => [
      uniqueIndex(`${table}_source_external_id_key`).on(t.source, t.externalId),
      index(`${table}_${owner.column}_idx`).on(t.ownerId),
      check(`${table}_source_check`, sql`${t.source} ~ '^[a-z][a-z0-9-]*$'`),
    ],
  );
}

/**
 * AI enrichment state of an owner (artist, painting):
 * - `enrichedAt`: when Claude's additions were saved; null = still to do;
 * - `enrichClaimedUntil`: a run is working on it until then (a lease, so two runs never take
 *   the same one, and a crashed run's claim runs out);
 * - `enrichSkippedReason`: Claude couldn't enrich it (an unknown painting…): it is not offered
 *   again until cleared.
 */
export const enrichmentColumns = () => ({
  enrichedAt: timestamp('enriched_at', { withTimezone: true }),
  enrichClaimedUntil: timestamp('enrich_claimed_until', { withTimezone: true }),
  enrichSkippedReason: text('enrich_skipped_reason'),
});

/**
 * Year or range of a work: 1665 is from = to = 1665; 1830–1832 is a range; both null when
 * unknown. Signed, so BCE works. `circa`: the years are approximate ("c. 1665").
 */
export const yearColumns = () => ({
  yearFrom: smallint('year_from'),
  yearTo: smallint('year_to'),
  yearCirca: boolean('year_circa').notNull().default(false),
});
/** Both ends set or both null, in order; and an index for year filters. */
export const yearRules = (
  table: string,
  t: { yearFrom: PgColumn; yearTo: PgColumn },
) => [
  index(`${table}_years_idx`).on(t.yearFrom, t.yearTo),
  check(
    `${table}_years_check`,
    sql`(${t.yearFrom} IS NULL) = (${t.yearTo} IS NULL) AND (${t.yearTo} IS NULL OR ${t.yearTo} >= ${t.yearFrom})`,
  ),
];

/**
 * A many-to-many link from an owner (artist, painting, style) to a lookup row. Deleting the owner deletes
 * its links; a lookup row still in use can't be deleted. The lookup side is indexed for filters.
 */
export function link<const T extends string>(
  table: T,
  owner: { column: string; ref: () => AnyPgColumn },
  target: { column: string; ref: () => AnyPgColumn },
) {
  return pgTable(
    table,
    {
      ownerId: uuid(owner.column)
        .notNull()
        .references(owner.ref, { onDelete: 'cascade' }),
      targetId: uuid(target.column).notNull().references(target.ref),
    },
    (t) => [
      primaryKey({ columns: [t.ownerId, t.targetId] }),
      index(`${table}_${target.column}_idx`).on(t.targetId),
    ],
  );
}
