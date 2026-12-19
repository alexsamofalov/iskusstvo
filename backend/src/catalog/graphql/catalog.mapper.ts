import type { Book } from '../../db/schema/index.js';
import type {
  LocalizedArtist,
  LocalizedPainting,
} from '../catalog.repository.js';
import type { Term } from '../shared/catalog.types.js';
import { pickName, yearRange } from '../shared/graphql/common.mapper.js';
import type { BookEntryRow, EditionRow } from '../books.repository.js';
import type { LocalizedWork } from '../literature.repository.js';
import type { LocalizedTrack } from '../music.repository.js';
import type {
  ArtistModel,
  MusicTrackModel,
  PaintingModel,
  StyleModel,
} from './catalog.model.js';
import type {
  BookEditionModel,
  BookEntryModel,
  BookModel,
} from './books.model.js';
import type { LiteraryWorkModel } from './literature.model.js';

export function toStyleModel(term: Term, locale: string): StyleModel {
  return { slug: term.slug, name: pickName(term.names, locale), locale };
}

export function toArtistModel(
  row: LocalizedArtist,
  locale: string,
): ArtistModel {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    biography: row.biography,
    birthYear: row.birthYear,
    deathYear: row.deathYear,
    locale,
  };
}

export function toTrackModel(
  row: LocalizedTrack,
  locale: string,
): MusicTrackModel {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    lyrics: row.lyrics,
    year: yearRange(row),
    audioId: row.audioId,
    imageId: row.imageId,
    locale,
  };
}

/** A novel or a poem: both GraphQL types have this shape. */
export function toWorkModel(
  row: LocalizedWork,
  locale: string,
): LiteraryWorkModel {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    year: yearRange(row),
    languageCode: row.languageCode,
    locale,
  };
}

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

export function toPaintingModel(
  row: LocalizedPainting,
  locale: string,
): PaintingModel {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    year: yearRange(row),
    imageId: row.imageId,
    locale,
  };
}
