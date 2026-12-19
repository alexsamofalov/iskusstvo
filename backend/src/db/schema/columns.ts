import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  timestamp,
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
