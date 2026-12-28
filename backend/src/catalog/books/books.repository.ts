import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  sql,
  type SQL,
} from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  bookNovels,
  bookPoems,
  books,
  documentUploads,
  type Book,
} from '../../db/schema/index.js';
import type { ListArgs, Page } from '../shared/catalog.types.js';
import { groupBy, pageOf, strip } from '../shared/query-helpers.js';
import {
  worksOf,
  type LiteraryKind,
} from '../literature/literature.repository.js';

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

/** Books on the site: not withdrawn. */
const shown = isNull(books.withdrawnReason);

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
      .where(and(eq(books.slug, slug), shown));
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
      shown,
      after ? lt(books.id, after) : undefined,
      filter.language === undefined
        ? undefined
        : eq(books.languageCode, filter.language),
      containing('novel', filter.novel),
      containing('poem', filter.poem),
    ];
    const rows = await this.db
      .select()
      .from(books)
      .where(and(...conditions))
      .orderBy(desc(books.id))
      .limit(first + 1);
    return pageOf(rows, first);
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
          shown,
          language === undefined ? undefined : eq(books.languageCode, language),
        ),
      )
      .orderBy(sql`${books.yearFrom} ASC NULLS LAST`, asc(books.id));
    return groupBy(workIds, rows, (row) => row.workId, strip('workId'));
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
