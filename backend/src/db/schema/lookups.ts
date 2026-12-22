import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
  type PgColumnBuilderBase,
  boolean,
} from 'drizzle-orm/pg-core';
import {
  id,
  names,
  hasEnglishName,
  wikidataId,
  wikidataRules,
} from './columns.js';

/** Lookup tables, and the helpers that point at them (translations, keywords). */

/**
 * ISO 639 languages: what works are written in, and the locales of translations. Only a
 * locale is asked of sources and offered for names and titles; the language of a Latin poem
 * or a Persian ghazal is not one.
 */
export const languages = pgTable(
  'languages',
  {
    code: text('code').primaryKey(),
    names: names(),
    /** The catalog has names and titles in it: what scrapers ask sources for. */
    isLocale: boolean('is_locale').notNull().default(false),
  },
  (t) => [
    hasEnglishName('languages', t.names),
    check('languages_code_check', sql`${t.code} ~ '^[a-z]{2,3}$'`),
  ],
);

/** Countries, historical states included (the Dutch Republic has no ISO code). */
export const countries = pgTable(
  'countries',
  {
    id: id(),
    slug: text('slug').notNull(),
    isoCode: char('iso_code', { length: 2 }),
    names: names(),
    wikidataId: wikidataId(),
  },
  (t) => [
    uniqueIndex('countries_slug_key').on(t.slug),
    uniqueIndex('countries_iso_code_key').on(t.isoCode),
    hasEnglishName('countries', t.names),
    ...wikidataRules('countries', t.wikidataId),
  ],
);

/** Museums and collections that keep paintings: the Met, the Hermitage, the Prado… */
export const museums = pgTable(
  'museums',
  {
    id: id(),
    slug: text('slug').notNull(),
    names: names(),
    countryId: uuid('country_id').references(() => countries.id),
    wikidataId: wikidataId(),
  },
  (t) => [
    uniqueIndex('museums_slug_key').on(t.slug),
    hasEnglishName('museums', t.names),
    index('museums_country_id_idx').on(t.countryId),
    ...wikidataRules('museums', t.wikidataId),
  ],
);

/** What an artist does: painter, writer, sculptor… */
export const professions = pgTable(
  'professions',
  {
    id: id(),
    slug: text('slug').notNull(),
    names: names(),
    wikidataId: wikidataId(),
  },
  (t) => [
    uniqueIndex('professions_slug_key').on(t.slug),
    hasEnglishName('professions', t.names),
    ...wikidataRules('professions', t.wikidataId),
  ],
);

/** Art movements and styles: Baroque, Ukiyo-e, Impressionism… */
export const styles = pgTable(
  'styles',
  {
    id: id(),
    slug: text('slug').notNull(),
    names: names(),
    wikidataId: wikidataId(),
  },
  (t) => [
    uniqueIndex('styles_slug_key').on(t.slug),
    hasEnglishName('styles', t.names),
    ...wikidataRules('styles', t.wikidataId),
  ],
);

/** Kinds of art: painting, sculpture, music, novel, poem, film… */
export const artTypes = pgTable(
  'art_types',
  { id: id(), slug: text('slug').notNull(), names: names() },
  (t) => [
    uniqueIndex('art_types_slug_key').on(t.slug),
    hasEnglishName('art_types', t.names),
  ],
);

/** Free tags for artists and paintings; a painting weighs each of its keywords. */
export const keywords = pgTable(
  'keywords',
  {
    id: id(),
    slug: text('slug').notNull(),
    names: names(),
    wikidataId: wikidataId(),
  },
  (t) => [
    uniqueIndex('keywords_slug_key').on(t.slug),
    hasEnglishName('keywords', t.names),
    ...wikidataRules('keywords', t.wikidataId),
  ],
);

/**
 * Moods a work conveys: calm, joyful, melancholic… Shared by every kind of work, so one mood
 * finds paintings, music, novels and poems; a work can have several.
 */
export const moods = pgTable(
  'moods',
  {
    id: id(),
    slug: text('slug').notNull(),
    names: names(),
    wikidataId: wikidataId(),
  },
  (t) => [
    uniqueIndex('moods_slug_key').on(t.slug),
    hasEnglishName('moods', t.names),
    ...wikidataRules('moods', t.wikidataId),
  ],
);

/** Music genres: classical, opera, jazz, rock… Styles (Baroque, Romanticism) are shared. */
export const musicGenres = pgTable(
  'music_genres',
  { id: id(), slug: text('slug').notNull(), names: names() },
  (t) => [
    uniqueIndex('music_genres_slug_key').on(t.slug),
    hasEnglishName('music_genres', t.names),
  ],
);

/**
 * Names and texts of an entity by locale: one row per (owner, locale), `locale` a known
 * language. The owner column is `ownerId` in TypeScript whatever its SQL name, so one query
 * helper can localize any entity. Deleting the owner deletes its translations.
 */
export function translations<
  const T extends string,
  F extends Record<string, PgColumnBuilderBase>,
>(table: T, owner: { column: string; ref: () => AnyPgColumn }, fields: F) {
  return pgTable(
    table,
    {
      ownerId: uuid(owner.column)
        .notNull()
        .references(owner.ref, { onDelete: 'cascade' }),
      locale: text('locale')
        .notNull()
        .references(() => languages.code),
      ...fields,
    },
    (t) => [primaryKey({ columns: [t.ownerId, t.locale] })],
  );
}

/** Keyword weights: 1 is an ordinary tag, 10 the most telling one. */
export const KEYWORD_WEIGHT = { min: 1, max: 10, default: 1 } as const;

/**
 * The keywords of a work, each with its weight in that work: in a village on Christmas,
 * "christmas" (3) tells more than "village" (1), while in a village fair "village" may lead.
 * The same columns as the other links (`ownerId`, `targetId`) plus `weight`, so the
 * repository queries it like them.
 */
export function weightedKeywords<const T extends string>(
  table: T,
  owner: { column: string; ref: () => AnyPgColumn },
) {
  return pgTable(
    table,
    {
      ownerId: uuid(owner.column)
        .notNull()
        .references(owner.ref, { onDelete: 'cascade' }),
      targetId: uuid('keyword_id')
        .notNull()
        .references(() => keywords.id),
      weight: smallint('weight').notNull().default(KEYWORD_WEIGHT.default),
    },
    (t) => [
      primaryKey({ columns: [t.ownerId, t.targetId] }),
      index(`${table}_keyword_id_idx`).on(t.targetId),
      check(
        `${table}_weight_check`,
        sql`${t.weight} BETWEEN ${sql.raw(String(KEYWORD_WEIGHT.min))} AND ${sql.raw(String(KEYWORD_WEIGHT.max))}`,
      ),
    ],
  );
}
