import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { id, sources, timestamps, yearColumns, yearRules } from './columns.js';
import { documentUploads, imageUploads } from './uploads.js';
import { languages } from './lookups.js';
import { novels, poems } from './literature.js';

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
    /** Minutes to read the book file, from its words (documents/word-count.ts); null without one. */
    readingMinutes: integer('reading_minutes'),
    /**
     * Why the book is off the site (its file is a contents page, or part of the text); null
     * while it's shown. A withdrawn book is kept, so clearing this brings it back.
     */
    withdrawnReason: text('withdrawn_reason'),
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

export const bookNovels = bookContents('book_novels', {
  column: 'novel_id',
  ref: () => novels.id,
});
export const bookPoems = bookContents('book_poems', {
  column: 'poem_id',
  ref: () => poems.id,
});

const book = { column: 'book_id', ref: () => books.id };
/** Where the edition and its file were found: gutenberg (an ebook), wikisource (a page)… */
export const bookSources = sources('book_sources', book);

export type Book = typeof books.$inferSelect;
