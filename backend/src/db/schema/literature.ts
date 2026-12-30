import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  enrichmentColumns,
  id,
  link,
  sources,
  timestamps,
  wikidataId,
  wikidataRules,
  yearColumns,
  yearRules,
} from './columns.js';
import {
  languages,
  moods,
  styles,
  translations,
  weightedKeywords,
} from './lookups.js';
import { credits } from './artists.js';
import { imageUploads } from './uploads.js';

/**
 * A literary work (a novel, a poem): the work itself, not an edition. A novel's text lives only
 * in book files; a poem can also keep its text here (poem_texts). The work keeps what all its
 * editions share. `languageCode` is the language it was written in, so an edition or a text in
 * another language is a translation.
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
      wikidataId: wikidataId(),
      /** A picture of the work: a first edition's title page, an illustration. */
      imageId: uuid('image_id').references(() => imageUploads.id),
      ...enrichmentColumns(),
      ...timestamps(),
    },
    (t) => [
      uniqueIndex(`${table}_slug_key`).on(t.slug),
      ...wikidataRules(table, t.wikidataId),
      index(`${table}_language_code_idx`).on(t.languageCode),
      ...yearRules(table, t),
    ],
  );
}

export const novels = literaryWork('novels');
const novel = { column: 'novel_id', ref: () => novels.id };
export const novelTranslations = translations('novel_translations', novel, {
  title: text('title').notNull(),
  description: text('description'),
});
export const novelStyles = link('novel_styles', novel, {
  column: 'style_id',
  ref: () => styles.id,
});
export const novelMoods = link('novel_moods', novel, {
  column: 'mood_id',
  ref: () => moods.id,
});
export const novelKeywords = weightedKeywords('novel_keywords', novel);
/** Who wrote it; co-authors are several rows. Translators credit the book, not the work. */
export const novelArtists = credits('novel_artists', novel);
/** Where the novel was found: wikidata (the work's item)… */
export const novelSources = sources('novel_sources', novel);

export const poems = literaryWork('poems');
const poem = { column: 'poem_id', ref: () => poems.id };
export const poemTranslations = translations('poem_translations', poem, {
  title: text('title').notNull(),
  description: text('description'),
});
export const poemStyles = link('poem_styles', poem, {
  column: 'style_id',
  ref: () => styles.id,
});
export const poemMoods = link('poem_moods', poem, {
  column: 'mood_id',
  ref: () => moods.id,
});
export const poemKeywords = weightedKeywords('poem_keywords', poem);
export const poemArtists = credits('poem_artists', poem);
/** Where the poem was found: wikidata, wikisource (a poem page with no item)… */
export const poemSources = sources('poem_sources', poem);

export type Novel = typeof novels.$inferSelect;
export type Poem = typeof poems.$inferSelect;

/**
 * A poem's text as plain text, one row per language: the original (the poem's own language)
 * and translations. Poems are short, so they don't need a book file to be read. Line breaks are
 * kept as written.
 */
export const poemTexts = pgTable(
  'poem_texts',
  {
    poemId: uuid('poem_id')
      .notNull()
      .references(() => poems.id, { onDelete: 'cascade' }),
    languageCode: text('language_code')
      .notNull()
      .references(() => languages.code),
    text: text('text').notNull(),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.poemId, t.languageCode] }),
    check('poem_texts_text_check', sql`btrim(${t.text}) <> ''`),
  ],
);
