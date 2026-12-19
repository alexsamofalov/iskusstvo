import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  inArray,
  lt,
  sql,
  type SQL,
} from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  artists,
  bookArtists,
  bookNovels,
  bookPoems,
  books,
  documentUploads,
  type Book,
  type DocumentUpload,
} from '../db/schema.js';
import {
  groupBy,
  strip,
  type ListArgs,
  type Page,
} from './catalog.repository.js';
import { worksOf, type LiteraryKind } from './literature.repository.js';

/** The contents tables, by kind of work; both have the same columns (bookContents()). */
const CONTENTS = { novel: bookNovels, poem: bookPoems } as const;
const contentsOf = (kind: LiteraryKind) =>
  CONTENTS[kind] as unknown as typeof bookNovels;
const KINDS: LiteraryKind[] = ['novel', 'poem'];

/** One work in a book: where it sits, the pdf pages it takes, and its original language. */
export interface BookEntryRow {
  kind: LiteraryKind;
  workId: string;
  position: number;
  pageStart: number | null;
  pageEnd: number | null;
  /** The work's original language: the book translates it when its own language differs. */
  workLanguageCode: string;
}

/** A book that contains a work, with the pages the work takes in it. */
export interface EditionRow {
  book: Book;
  pageStart: number | null;
  pageEnd: number | null;
}

export interface BookFilter {
  /** ISO 639-1 code: books in this language. */
  language?: string;
  /** Artist slug: books this artist is credited on (translated, edited, illustrated). */
  artist?: string;
  /** Novel slug: books that contain this novel. */
  novel?: string;
  /** Poem slug: books that contain this poem. */
  poem?: string;
}

/** A page range that goes past the last page of the book's pdf. */
export interface PageRangeProblem {
  bookId: string;
  kind: LiteraryKind;
  workId: string;
  pageEnd: number;
  pageCount: number;
}

/**
 * Read side of books. A book is in one language and keeps its texts as printed, so its rows
 * need no locale; the works it contains are localized by LiteratureRepository.worksById.
 */
@Injectable()
export class BooksRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findBySlug(slug: string): Promise<Book | undefined> {
    const [row] = await this.db
      .select()
      .from(books)
      .where(eq(books.slug, slug));
    return row;
  }

  async list({
    first,
    after,
    filter = {},
  }: Omit<ListArgs<BookFilter>, 'locale'>): Promise<Page<Book>> {
    const containing = (kind: LiteraryKind, slug: string | undefined) => {
      if (slug === undefined) return undefined;
      const contents = contentsOf(kind);
      const { work } = worksOf(kind);
      return inArray(
        books.id,
        this.db
          .select({ id: contents.bookId })
          .from(contents)
          .innerJoin(work, eq(work.id, contents.workId))
          .where(eq(work.slug, slug)),
      );
    };
    const conditions: (SQL | undefined)[] = [
      after ? lt(books.id, after) : undefined,
      filter.language === undefined
        ? undefined
        : eq(books.languageCode, filter.language),
      filter.artist === undefined
        ? undefined
        : inArray(
            books.id,
            this.db
              .select({ id: bookArtists.workId })
              .from(bookArtists)
              .innerJoin(artists, eq(artists.id, bookArtists.artistId))
              .where(eq(artists.slug, filter.artist)),
          ),
      containing('novel', filter.novel),
      containing('poem', filter.poem),
    ];
    const rows = await this.db
      .select()
      .from(books)
      .where(and(...conditions))
      .orderBy(desc(books.id))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
  }

  /** The books each artist is credited on, earliest first (undated last). */
  async booksByArtist(
    artistIds: readonly string[],
  ): Promise<Map<string, Book[]>> {
    const rows = await this.db
      .select({ artistId: bookArtists.artistId, ...getTableColumns(books) })
      .from(books)
      .innerJoin(bookArtists, eq(bookArtists.workId, books.id))
      .where(inArray(bookArtists.artistId, [...artistIds]))
      .orderBy(sql`${books.yearFrom} ASC NULLS LAST`, asc(books.id));
    return groupBy(artistIds, rows, (row) => row.artistId, strip('artistId'));
  }

  /** What each book contains, novels and poems together, in position order. */
  async contentsByBook(
    bookIds: readonly string[],
  ): Promise<Map<string, BookEntryRow[]>> {
    const perKind = await Promise.all(
      KINDS.map(async (kind) => {
        const contents = contentsOf(kind);
        const { work } = worksOf(kind);
        const rows = await this.db
          .select({
            bookId: contents.bookId,
            workId: contents.workId,
            position: contents.position,
            pageStart: contents.pageStart,
            pageEnd: contents.pageEnd,
            workLanguageCode: work.languageCode,
          })
          .from(contents)
          .innerJoin(work, eq(work.id, contents.workId))
          .where(inArray(contents.bookId, [...bookIds]));
        return rows.map((row) => ({ ...row, kind }));
      }),
    );
    const rows = perKind
      .flat()
      .sort(
        (a, b) =>
          a.position - b.position ||
          KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind),
      );
    return groupBy(bookIds, rows, (row) => row.bookId, strip('bookId'));
  }

  /**
   * The books that contain each work, earliest first (undated last); only those in
   * `language` when it is given: "War and Peace in French".
   */
  async editionsByWork(
    kind: LiteraryKind,
    workIds: readonly string[],
    language?: string,
  ): Promise<Map<string, EditionRow[]>> {
    const contents = contentsOf(kind);
    const rows = await this.db
      .select({
        workId: contents.workId,
        pageStart: contents.pageStart,
        pageEnd: contents.pageEnd,
        book: books,
      })
      .from(contents)
      .innerJoin(books, eq(books.id, contents.bookId))
      .where(
        and(
          inArray(contents.workId, [...workIds]),
          language === undefined ? undefined : eq(books.languageCode, language),
        ),
      )
      .orderBy(sql`${books.yearFrom} ASC NULLS LAST`, asc(books.id));
    return groupBy(workIds, rows, (row) => row.workId, strip('workId'));
  }

  async documentsById(
    ids: readonly string[],
  ): Promise<Map<string, DocumentUpload>> {
    const rows = await this.db
      .select()
      .from(documentUploads)
      .where(inArray(documentUploads.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row]));
  }

  /**
   * Page ranges past the last page of the book's pdf. The database can't check this (the page
   * count is in another table, and known only once the file is imported), so this query does:
   * run it after linking files or editing contents, and fix what it finds.
   */
  async pageRangeProblems(): Promise<PageRangeProblem[]> {
    const perKind = await Promise.all(
      KINDS.map(async (kind) => {
        const contents = contentsOf(kind);
        const rows = await this.db
          .select({
            bookId: contents.bookId,
            workId: contents.workId,
            pageEnd: sql<number>`${contents.pageEnd}`,
            pageCount: sql<number>`${documentUploads.pageCount}`,
          })
          .from(contents)
          .innerJoin(books, eq(books.id, contents.bookId))
          .innerJoin(documentUploads, eq(documentUploads.id, books.documentId))
          .where(gt(contents.pageEnd, documentUploads.pageCount))
          .orderBy(asc(contents.bookId), asc(contents.position));
        return rows.map((row) => ({ ...row, kind }));
      }),
    );
    return perKind.flat();
  }
}
