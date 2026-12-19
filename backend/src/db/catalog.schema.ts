import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  integer,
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
import { audioUploads, documentUploads, imageUploads } from './schema.js';

/**
 * Artists, paintings, music and literature (novels, poems and the books that contain them).
 *
 * Translations:
 * - artists and paintings keep their names and long texts in *_translations tables, one row
 *   per (entity, locale): a new language is new rows, never a new column;
 * - lookup tables (languages, countries, professions, art types, styles, keywords) keep their
 *   short labels in `names` jsonb, e.g. {"en": "Baroque", "ru": "Барокко"}.
 * English (`en`) is the required fallback in both: every lookup has an `en` name, and the API
 * falls back to the `en` translation when the requested one is missing.
 */

/** Labels by locale; `en` is always present (checked by the database). */
export type Names = Record<string, string> & { en: string };

// uuidv7: time-ordered, so listings page by id alone (newest first) on the primary key.
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`);
const names = () => jsonb('names').$type<Names>().notNull();
const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
const hasEnglishName = (table: string, column: PgColumn) =>
  check(`${table}_names_en_check`, sql`${column} ? 'en'`);

/**
 * Year or range of a work: 1665 is from = to = 1665; 1830–1832 is a range; both null when
 * unknown. Signed, so BCE works. `circa`: the years are approximate ("c. 1665").
 */
const yearColumns = () => ({
  yearFrom: smallint('year_from'),
  yearTo: smallint('year_to'),
  yearCirca: boolean('year_circa').notNull().default(false),
});
/** Both ends set or both null, in order; and an index for year filters. */
const yearRules = (
  table: string,
  t: { yearFrom: PgColumn; yearTo: PgColumn },
) => [
  index(`${table}_years_idx`).on(t.yearFrom, t.yearTo),
  check(
    `${table}_years_check`,
    sql`(${t.yearFrom} IS NULL) = (${t.yearTo} IS NULL) AND (${t.yearTo} IS NULL OR ${t.yearTo} >= ${t.yearFrom})`,
  ),
];

// ─── Lookups ─────────────────────────────────────────────────────────────────

/** ISO 639-1 languages: what writers write in, and the locales of translations. */
export const languages = pgTable(
  'languages',
  {
    code: text('code').primaryKey(),
    names: names(),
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
  },
  (t) => [
    uniqueIndex('countries_slug_key').on(t.slug),
    uniqueIndex('countries_iso_code_key').on(t.isoCode),
    hasEnglishName('countries', t.names),
  ],
);

/** What an artist does: painter, writer, sculptor… */
export const professions = pgTable(
  'professions',
  { id: id(), slug: text('slug').notNull(), names: names() },
  (t) => [
    uniqueIndex('professions_slug_key').on(t.slug),
    hasEnglishName('professions', t.names),
  ],
);

/** Art movements and styles: Baroque, Ukiyo-e, Impressionism… */
export const styles = pgTable(
  'styles',
  { id: id(), slug: text('slug').notNull(), names: names() },
  (t) => [
    uniqueIndex('styles_slug_key').on(t.slug),
    hasEnglishName('styles', t.names),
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
  { id: id(), slug: text('slug').notNull(), names: names() },
  (t) => [
    uniqueIndex('keywords_slug_key').on(t.slug),
    hasEnglishName('keywords', t.names),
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

// ─── Artists ─────────────────────────────────────────────────────────────────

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

export const artistTranslations = pgTable(
  'artist_translations',
  {
    artistId: uuid('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    locale: text('locale')
      .notNull()
      .references(() => languages.code),
    name: text('name').notNull(),
    biography: text('biography'),
  },
  (t) => [primaryKey({ columns: [t.artistId, t.locale] })],
);

/**
 * A many-to-many link from an owner (artist, painting, style) to a lookup row. Deleting the owner deletes
 * its links; a lookup row still in use can't be deleted. The lookup side is indexed for filters.
 */
function link<const T extends string>(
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

/**
 * Who made a work, in credit order (position 0 first): none (anonymous), one, or several.
 * A plain list, no roles. Deleting the work or the artist deletes the credit.
 */
function credits<const T extends string>(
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

const artist = { column: 'artist_id', ref: () => artists.id };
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

// ─── Paintings ───────────────────────────────────────────────────────────────

export const paintings = pgTable(
  'paintings',
  {
    id: id(),
    slug: text('slug').notNull(),
    ...yearColumns(),
    /** The one image of the painting; an image shows one painting. */
    imageId: uuid('image_id').references(() => imageUploads.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('paintings_slug_key').on(t.slug),
    uniqueIndex('paintings_image_id_key').on(t.imageId),
    ...yearRules('paintings', t),
  ],
);

export const paintingTranslations = pgTable(
  'painting_translations',
  {
    paintingId: uuid('painting_id')
      .notNull()
      .references(() => paintings.id, { onDelete: 'cascade' }),
    locale: text('locale')
      .notNull()
      .references(() => languages.code),
    name: text('name').notNull(),
    description: text('description'),
  },
  (t) => [primaryKey({ columns: [t.paintingId, t.locale] })],
);

const painting = { column: 'painting_id', ref: () => paintings.id };
export const paintingStyles = link('painting_styles', painting, {
  column: 'style_id',
  ref: () => styles.id,
});
/** Keyword weights: 1 is an ordinary tag, 10 the most telling one. */
export const KEYWORD_WEIGHT = { min: 1, max: 10, default: 1 } as const;

/**
 * The keywords of a work, each with its weight in that work: in a village on Christmas,
 * "christmas" (3) tells more than "village" (1), while in a village fair "village" may lead.
 * The same columns as the other links (`ownerId`, `targetId`) plus `weight`, so the
 * repository queries it like them.
 */
function weightedKeywords<const T extends string>(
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

export const paintingKeywords = weightedKeywords('painting_keywords', painting);

/** Who painted it: workshops and collaborations have several artists. */
export const paintingArtists = credits('painting_artists', painting);

// ─── Music ───────────────────────────────────────────────────────────────────

/** A piece of music: a song, a movement, a recording. Albums come later. */
export const musicTracks = pgTable(
  'music_tracks',
  {
    id: id(),
    slug: text('slug').notNull(),
    /** 1804–1808 for a symphony. */
    ...yearColumns(),
    /** The mp3; one file belongs to one track. Null until one is linked. */
    audioId: uuid('audio_id').references(() => audioUploads.id),
    /** Cover art; tracks of one album can share it. */
    imageId: uuid('image_id').references(() => imageUploads.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('music_tracks_slug_key').on(t.slug),
    uniqueIndex('music_tracks_audio_id_key').on(t.audioId),
    ...yearRules('music_tracks', t),
  ],
);

export const musicTrackTranslations = pgTable(
  'music_track_translations',
  {
    trackId: uuid('track_id')
      .notNull()
      .references(() => musicTracks.id, { onDelete: 'cascade' }),
    locale: text('locale')
      .notNull()
      .references(() => languages.code),
    title: text('title').notNull(),
    description: text('description'),
    /** The lyrics in this locale: the original, or a translation. */
    lyrics: text('lyrics'),
  },
  (t) => [primaryKey({ columns: [t.trackId, t.locale] })],
);

const track = { column: 'track_id', ref: () => musicTracks.id };
export const musicTrackStyles = link('music_track_styles', track, {
  column: 'style_id',
  ref: () => styles.id,
});
export const musicTrackGenres = link('music_track_genres', track, {
  column: 'genre_id',
  ref: () => musicGenres.id,
});
export const musicTrackKeywords = weightedKeywords(
  'music_track_keywords',
  track,
);

/** The languages the track is sung in; none for instrumental music. */
export const musicTrackLanguages = pgTable(
  'music_track_languages',
  {
    trackId: uuid('track_id')
      .notNull()
      .references(() => musicTracks.id, { onDelete: 'cascade' }),
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
  },
  (t) => [
    primaryKey({ columns: [t.trackId, t.languageCode] }),
    index('music_track_languages_language_code_idx').on(t.languageCode),
  ],
);

/** Who made it: composer, performers… */
export const musicTrackArtists = credits('music_track_artists', track);

// ─── Literature ──────────────────────────────────────────────────────────────

/**
 * A literary work (a novel, a poem): the work itself, not an edition. Its text lives only in
 * book files; the work keeps what all its editions share. `languageCode` is the language it
 * was written in, so an edition in another language is a translation.
 */
function literaryWork<const T extends string>(table: T) {
  return pgTable(
    table,
    {
      id: id(),
      slug: text('slug').notNull(),
      languageCode: text('language_code')
        .notNull()
        .references(() => languages.code),
      /** When it was written: 1863–1869 for War and Peace. */
      ...yearColumns(),
      ...timestamps(),
    },
    (t) => [
      uniqueIndex(`${table}_slug_key`).on(t.slug),
      index(`${table}_language_code_idx`).on(t.languageCode),
      ...yearRules(table, t),
    ],
  );
}

/** The title and description by locale (the text itself is in the books). */
function literaryTranslations<const T extends string>(
  table: T,
  owner: { column: string; ref: () => AnyPgColumn },
) {
  return pgTable(
    table,
    {
      workId: uuid(owner.column)
        .notNull()
        .references(owner.ref, { onDelete: 'cascade' }),
      locale: text('locale')
        .notNull()
        .references(() => languages.code),
      title: text('title').notNull(),
      description: text('description'),
    },
    (t) => [primaryKey({ columns: [t.workId, t.locale] })],
  );
}

export const novels = literaryWork('novels');
const novel = { column: 'novel_id', ref: () => novels.id };
export const novelTranslations = literaryTranslations(
  'novel_translations',
  novel,
);
export const novelStyles = link('novel_styles', novel, {
  column: 'style_id',
  ref: () => styles.id,
});
export const novelKeywords = weightedKeywords('novel_keywords', novel);
/** Who wrote it; co-authors are several rows. Translators credit the book, not the work. */
export const novelArtists = credits('novel_artists', novel);

export const poems = literaryWork('poems');
const poem = { column: 'poem_id', ref: () => poems.id };
export const poemTranslations = literaryTranslations('poem_translations', poem);
export const poemStyles = link('poem_styles', poem, {
  column: 'style_id',
  ref: () => styles.id,
});
export const poemKeywords = weightedKeywords('poem_keywords', poem);
export const poemArtists = credits('poem_artists', poem);

// ─── Books ───────────────────────────────────────────────────────────────────

/**
 * An edition: one book in one language, with its file (pdf or epub). Its title and texts are
 * in that language, as printed, so a book has no translations table: a translation of a
 * novel is another book.
 */
export const books = pgTable(
  'books',
  {
    id: id(),
    slug: text('slug').notNull(),
    /** The one language of the book; a work in another original language is translated. */
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    description: text('description'),
    publisher: text('publisher'),
    isbn: text('isbn'),
    /** Publication year; a range for an edition in several volumes. */
    ...yearColumns(),
    /** The book file; one file is one book. Null until one is linked. */
    documentId: uuid('document_id').references(() => documentUploads.id),
    /** The cover. */
    imageId: uuid('image_id').references(() => imageUploads.id),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('books_slug_key').on(t.slug),
    uniqueIndex('books_isbn_key').on(t.isbn),
    uniqueIndex('books_document_id_key').on(t.documentId),
    index('books_language_code_idx').on(t.languageCode),
    ...yearRules('books', t),
  ],
);

const book = { column: 'book_id', ref: () => books.id };
/** Who made this edition: translators, editors, illustrators (the authors credit the works). */
export const bookArtists = credits('book_artists', book);

/**
 * The works a book contains, in order, with the pages they take in the pdf: a book holds
 * several works and a work is in many books, once per book. Pages are both set or both null
 * (an epub reflows, so it has none). Deleting the book deletes its contents; a work that is in
 * a book can't be deleted.
 */
function bookContents<const T extends string>(
  table: T,
  work: { column: string; ref: () => AnyPgColumn },
) {
  return pgTable(
    table,
    {
      bookId: uuid('book_id')
        .notNull()
        .references(() => books.id, { onDelete: 'cascade' }),
      workId: uuid(work.column).notNull().references(work.ref),
      position: smallint('position').notNull().default(0),
      pageStart: integer('page_start'),
      pageEnd: integer('page_end'),
    },
    (t) => [
      primaryKey({ columns: [t.bookId, t.workId] }),
      index(`${table}_${work.column}_idx`).on(t.workId),
      check(
        `${table}_pages_check`,
        sql`(${t.pageStart} IS NULL) = (${t.pageEnd} IS NULL) AND (${t.pageStart} IS NULL OR (${t.pageStart} >= 1 AND ${t.pageEnd} >= ${t.pageStart}))`,
      ),
    ],
  );
}

export const bookNovels = bookContents('book_novels', novel);
export const bookPoems = bookContents('book_poems', poem);

export type Artist = typeof artists.$inferSelect;
export type Painting = typeof paintings.$inferSelect;
export type MusicTrack = typeof musicTracks.$inferSelect;
export type Novel = typeof novels.$inferSelect;
export type Poem = typeof poems.$inferSelect;
export type Book = typeof books.$inferSelect;
