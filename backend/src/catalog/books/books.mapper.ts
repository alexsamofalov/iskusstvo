import type { Book } from '../../db/schema/index.js';
import { yearRange } from '../shared/graphql/common.mapper.js';
import type { BookEntryRow, EditionRow } from './books.repository.js';
import type {
  BookEditionModel,
  BookEntryModel,
  BookModel,
} from './books.model.js';

export function toBookModel(row: Book, locale: string): BookModel {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    description: row.description,
    publisher: row.publisher,
    isbn: row.isbn,
    year: yearRange(row),
    readingMinutes: row.readingMinutes,
    languageCode: row.languageCode,
    documentId: row.documentId,
    imageId: row.imageId,
    locale,
  };
}

/** `bookLanguage`: the book's; the entry is a translation when the work's differs. */
export function toBookEntryModel(
  row: BookEntryRow,
  bookLanguage: string,
  locale: string,
): BookEntryModel {
  return {
    position: row.position,
    pageStart: row.pageStart,
    pageEnd: row.pageEnd,
    isTranslation: row.workLanguageCode !== bookLanguage,
    kind: row.kind,
    workId: row.workId,
    locale,
  };
}

/** `workLanguage`: the work's original language. */
export function toBookEditionModel(
  row: EditionRow,
  workLanguage: string,
  locale: string,
): BookEditionModel {
  return {
    book: toBookModel(row.book, locale),
    pageStart: row.pageStart,
    pageEnd: row.pageEnd,
    isTranslation: row.book.languageCode !== workLanguage,
  };
}
