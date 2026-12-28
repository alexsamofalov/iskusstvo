import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  books,
  readingProgress,
  type Book,
  type ReadingProgress,
} from '../db/schema/index.js';

/** Through this much of the book, it counts as read. */
export const FINISHED_AT = 0.98;

export interface Place {
  chapter: number;
  at: number;
  progress: number;
  /** When it was read, by the reader's clock. */
  readAt: Date;
}

const t = readingProgress;

/** Members' places in books, and the books they finished. */
@Injectable()
export class ReadingRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async bookExists(bookId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: books.id })
      .from(books)
      .where(and(eq(books.id, bookId), isNull(books.withdrawnReason)));
    return Boolean(row);
  }

  async find(
    userId: string,
    bookId: string,
  ): Promise<{ progress: ReadingProgress; book: Book } | undefined> {
    const [row] = await this.db
      .select({ progress: t, book: books })
      .from(t)
      .innerJoin(books, eq(books.id, t.bookId))
      .where(
        and(
          eq(t.userId, userId),
          eq(t.bookId, bookId),
          isNull(books.withdrawnReason),
        ),
      );
    return row;
  }

  /**
   * Keeps the place unless the one stored was read later (another device, an older tab).
   * Reaching the end marks the book read; going back keeps it read.
   */
  async save(userId: string, bookId: string, place: Place): Promise<void> {
    const finished = place.progress >= FINISHED_AT ? place.readAt : null;
    await this.db
      .insert(t)
      .values({
        userId,
        bookId,
        chapter: place.chapter,
        at: place.at,
        progress: place.progress,
        updatedAt: place.readAt,
        finishedAt: finished,
      })
      .onConflictDoUpdate({
        target: [t.userId, t.bookId],
        set: {
          chapter: sql`excluded.chapter`,
          at: sql`excluded.at`,
          progress: sql`excluded.progress`,
          updatedAt: sql`excluded.updated_at`,
          finishedAt: sql`coalesce(${t.finishedAt}, excluded.finished_at)`,
        },
        setWhere: sql`${t.updatedAt} <= excluded.updated_at`,
      });
  }

  /** Marks the book read (from its start, when it was never opened). */
  async markRead(userId: string, bookId: string, now: Date): Promise<void> {
    await this.db
      .insert(t)
      .values({
        userId,
        bookId,
        chapter: 0,
        at: 0,
        progress: 0,
        finishedAt: now,
      })
      .onConflictDoUpdate({
        target: [t.userId, t.bookId],
        set: { finishedAt: sql`coalesce(${t.finishedAt}, ${now})` },
      });
  }

  async markUnread(userId: string, bookId: string): Promise<void> {
    await this.db
      .update(t)
      .set({ finishedAt: null })
      .where(and(eq(t.userId, userId), eq(t.bookId, bookId)));
  }

  /** Books being read (last read first) or finished (last finished first), with the book. */
  list(
    userId: string,
    finished: boolean,
    first: number,
  ): Promise<{ progress: ReadingProgress; book: Book }[]> {
    return this.db
      .select({ progress: t, book: books })
      .from(t)
      .innerJoin(books, eq(books.id, t.bookId))
      .where(
        and(
          eq(t.userId, userId),
          isNull(books.withdrawnReason),
          finished ? isNotNull(t.finishedAt) : isNull(t.finishedAt),
        ),
      )
      .orderBy(
        finished ? desc(t.finishedAt) : desc(t.updatedAt),
        desc(t.bookId),
      )
      .limit(first);
  }
}
