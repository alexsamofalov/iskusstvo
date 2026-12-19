import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { id, timestamps, link } from './columns.js';
import { imageUploads } from './uploads.js';
import {
  languages,
  countries,
  professions,
  styles,
  artTypes,
  keywords,
  translations,
} from './lookups.js';

/** Artists, what they are linked to, and `credits()`: who made a work. */

export const artists = pgTable(
  'artists',
  {
    id: id(),
    /** Language-neutral, for URLs: johannes-vermeer. */
    slug: text('slug').notNull(),
    /** Signed: negative years are BCE. Null when unknown. */
    birthYear: smallint('birth_year'),
    deathYear: smallint('death_year'),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('artists_slug_key').on(t.slug),
    check(
      'artists_years_check',
      sql`${t.deathYear} IS NULL OR ${t.birthYear} IS NULL OR ${t.deathYear} >= ${t.birthYear}`,
    ),
  ],
);

const artist = { column: 'artist_id', ref: () => artists.id };
export const artistTranslations = translations('artist_translations', artist, {
  name: text('name').notNull(),
  biography: text('biography'),
});

/**
 * Who made a work, in credit order (position 0 first): none (anonymous), one, or several.
 * A plain list, no roles. Deleting the work or the artist deletes the credit.
 */
export function credits<const T extends string>(
  table: T,
  owner: { column: string; ref: () => AnyPgColumn },
) {
  return pgTable(
    table,
    {
      workId: uuid(owner.column)
        .notNull()
        .references(owner.ref, { onDelete: 'cascade' }),
      artistId: uuid('artist_id')
        .notNull()
        .references(() => artists.id, { onDelete: 'cascade' }),
      position: smallint('position').notNull().default(0),
    },
    (t) => [
      primaryKey({ columns: [t.workId, t.artistId] }),
      index(`${table}_artist_id_idx`).on(t.artistId),
    ],
  );
}

/**
 * The kinds of art a style applies to: Romanticism → painting, music, novel, poem; Ukiyo-e →
 * painting, graphic art. Deleting a style deletes its links; a kind of art in use can't be
 * deleted.
 */
export const styleArtTypes = link(
  'style_art_types',
  { column: 'style_id', ref: () => styles.id },
  { column: 'art_type_id', ref: () => artTypes.id },
);

export const artistStyles = link('artist_styles', artist, {
  column: 'style_id',
  ref: () => styles.id,
});
export const artistCountries = link('artist_countries', artist, {
  column: 'country_id',
  ref: () => countries.id,
});
export const artistKeywords = link('artist_keywords', artist, {
  column: 'keyword_id',
  ref: () => keywords.id,
});
export const artistProfessions = link('artist_professions', artist, {
  column: 'profession_id',
  ref: () => professions.id,
});

/** The languages a writer writes in (keyed by ISO code, not a uuid). */
export const artistLanguages = pgTable(
  'artist_languages',
  {
    artistId: uuid('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
  },
  (t) => [
    primaryKey({ columns: [t.artistId, t.languageCode] }),
    index('artist_languages_language_code_idx').on(t.languageCode),
  ],
);

/** An artist's images (portraits, photos…): each image belongs to one artist. */
export const artistImages = pgTable(
  'artist_images',
  {
    artistId: uuid('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    imageId: uuid('image_id')
      .notNull()
      .references(() => imageUploads.id),
    /** Display order, 0 first. */
    position: smallint('position').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.artistId, t.imageId] }),
    uniqueIndex('artist_images_image_id_key').on(t.imageId),
  ],
);

export type Artist = typeof artists.$inferSelect;
