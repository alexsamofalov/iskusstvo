import { index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { id, timestamps, yearColumns, yearRules, link } from './columns.js';
import {
  languages,
  moods,
  styles,
  translations,
  weightedKeywords,
} from './lookups.js';
import { credits } from './artists.js';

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

export type Novel = typeof novels.$inferSelect;
export type Poem = typeof poems.$inferSelect;
