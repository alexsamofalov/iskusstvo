import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { DRIZZLE, type Database, type DbExecutor } from '../db/db.module.js';
import {
  books,
  documentUploads,
  type DocumentFormat,
} from '../db/schema/index.js';
import { PUBLIC_DISK } from '../storage/storage.config.js';
import { countWords, WORDS_PER_MINUTE } from './word-count.js';

/**
 * Sets `books.reading_minutes` from the words of each book's file (see `readingMinutes()`):
 * the books of one document, or every book. Run when a file becomes ready, and when a book is
 * given a file that already is.
 */
export async function syncReadingMinutes(
  db: DbExecutor,
  { documentId }: { documentId?: string } = {},
): Promise<number> {
  // readingMinutes() in SQL: null for no words, else at least one minute.
  const minutes = sql<number | null>`(CASE WHEN ${documentUploads.wordCount} > 0
    THEN greatest(1, round(${documentUploads.wordCount}::numeric / ${WORDS_PER_MINUTE}))::int END)`;
  const rows = await db
    .update(books)
    .set({ readingMinutes: minutes })
    .from(documentUploads)
    .where(
      and(
        eq(books.documentId, documentUploads.id),
        sql`${books.readingMinutes} IS DISTINCT FROM ${minutes}`,
        documentId ? eq(documentUploads.id, documentId) : undefined,
      ),
    )
    .returning({ id: books.id });
  return rows.length;
}

export interface WordCountTotals {
  /** Book files read. */
  documents: number;
  /** Of them, the ones whose text couldn't be read (their word count stays null). */
  unreadable: number;
  /** Books whose reading time changed. */
  books: number;
}

/** How many book files are read at once: each is unzipped in memory. */
const PARALLEL = 4;

/**
 * Counts the words of book files already stored, which were imported before the probe counted
 * them, and sets their books' reading time.
 */
@Injectable()
export class ReadingTimeService {
  readonly logger = new Logger(ReadingTimeService.name);

  constructor(
    @Inject(DRIZZLE) readonly db: Database,
    @InjectDisk(PUBLIC_DISK) readonly publicDisk: StorageDisk,
  ) {}

  /**
   * @param all  count again the files that have a count (after the counting rules change);
   *             by default only those without one
   */
  async countStored(
    { all = false }: { all?: boolean } = {},
    onProgress?: (done: number, total: number) => void,
  ): Promise<WordCountTotals> {
    const rows = await this.db
      .select({
        id: documentUploads.id,
        file: documentUploads.file,
        format: documentUploads.format,
      })
      .from(documentUploads)
      .where(
        and(
          eq(documentUploads.status, 'ready'),
          isNotNull(documentUploads.file),
          isNotNull(documentUploads.format),
          all ? undefined : isNull(documentUploads.wordCount),
        ),
      )
      .orderBy(documentUploads.id);
    let done = 0;
    let unreadable = 0;
    const queue = [...rows];
    const work = async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        const words = await this.wordsOf(row.file!, row.format!);
        if (words === null) unreadable++;
        await this.db
          .update(documentUploads)
          .set({ wordCount: words })
          .where(eq(documentUploads.id, row.id));
        onProgress?.(++done, rows.length);
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
    const books = await syncReadingMinutes(this.db);
    return { documents: rows.length, unreadable, books };
  }

  private async wordsOf(
    file: string,
    format: DocumentFormat,
  ): Promise<number | null> {
    try {
      return await countWords(await this.publicDisk.getBuffer(file), format);
    } catch (error) {
      this.logger.warn(
        `Words of ${file} not counted: ${(error as Error).message}`,
      );
      return null;
    }
  }
}
