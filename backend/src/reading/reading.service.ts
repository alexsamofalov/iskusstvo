import { Injectable } from '@nestjs/common';
import { toBookModel } from '../catalog/books/books.mapper.js';
import {
  badInput,
  MAX_PAGE_SIZE,
} from '../catalog/shared/graphql/catalog.args.js';
import { isUuid } from '../catalog/works/works.model.js';
import type { Book, ReadingProgress } from '../db/schema/index.js';
import { notFound } from '../reactions/reactions.service.js';
import { ReadingRepository } from './reading.repository.js';
import type {
  ReadingPlaceInput,
  ReadingProgressModel,
  ReadingStatus,
} from './reading.model.js';

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function toProgressModel(
  row: ReadingProgress,
  readingMinutes: number | null,
): Omit<ReadingProgressModel, 'book'> {
  return {
    bookId: row.bookId,
    chapter: row.chapter,
    at: row.at,
    progress: row.progress,
    startedAt: row.startedAt,
    updatedAt: row.updatedAt,
    finishedAt: row.finishedAt,
    minutesLeft:
      readingMinutes === null
        ? null
        : row.finishedAt
          ? 0
          : Math.round(readingMinutes * (1 - row.progress)),
  };
}

/** Where members are in books, and which they've read. */
@Injectable()
export class ReadingService {
  constructor(private readonly repo: ReadingRepository) {}

  private async checkBook(bookId: string): Promise<void> {
    if (!isUuid(bookId) || !(await this.repo.bookExists(bookId)))
      notFound('No such book');
  }

  async save(
    userId: string,
    input: ReadingPlaceInput,
    now = new Date(),
  ): Promise<ReadingProgressModel> {
    if (
      !Number.isInteger(input.chapter) ||
      input.chapter < 0 ||
      input.chapter > 100_000
    )
      badInput('chapter must be a whole number from 0');
    if (![input.at, input.progress].every(Number.isFinite))
      badInput('at and progress must be numbers from 0 to 1');
    await this.checkBook(input.bookId);
    // A clock ahead of ours can't put a place beyond places read later.
    const readAt =
      input.readAt && input.readAt.getTime() < now.getTime()
        ? input.readAt
        : now;
    await this.repo.save(userId, input.bookId, {
      chapter: input.chapter,
      at: clamp01(input.at),
      progress: clamp01(input.progress),
      readAt,
    });
    return (await this.get(userId, input.bookId, 'en'))!;
  }

  async markRead(userId: string, bookId: string, read: boolean) {
    await this.checkBook(bookId);
    if (read) await this.repo.markRead(userId, bookId, new Date());
    else await this.repo.markUnread(userId, bookId);
    return this.get(userId, bookId, 'en');
  }

  async get(
    userId: string,
    bookId: string,
    locale: string,
  ): Promise<ReadingProgressModel | null> {
    if (!isUuid(bookId)) return null;
    const row = await this.repo.find(userId, bookId);
    return row ? this.view(row, locale) : null;
  }

  private view(
    { progress, book }: { progress: ReadingProgress; book: Book },
    locale: string,
  ): ReadingProgressModel {
    return {
      ...toProgressModel(progress, book.readingMinutes),
      book: toBookModel(book, locale),
    };
  }

  async list(
    userId: string,
    status: ReadingStatus,
    first: number,
    locale: string,
  ): Promise<ReadingProgressModel[]> {
    if (first < 1 || first > MAX_PAGE_SIZE)
      badInput(`first must be between 1 and ${MAX_PAGE_SIZE}`);
    const rows = await this.repo.list(userId, status === 'finished', first);
    return rows.map((row) => this.view(row, locale));
  }
}
