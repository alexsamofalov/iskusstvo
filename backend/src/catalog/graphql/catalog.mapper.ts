import type { Book, Names } from '../../db/schema/index.js';
import type {
  LocalizedArtist,
  LocalizedPainting,
} from '../catalog.repository.js';
import type {
  CatalogLanguage,
  Term,
  WeightedTerm,
} from '../shared/catalog.types.js';
import type { BookEntryRow, EditionRow } from '../books.repository.js';
import type { LocalizedWork } from '../literature.repository.js';
import type { LocalizedTrack } from '../music.repository.js';
import type {
  ArtistModel,
  Keyword,
  Language,
  MusicTrackModel,
  PaintingModel,
  StyleModel,
  Term as TermModel,
} from './catalog.model.js';
import type {
  BookEditionModel,
  BookEntryModel,
  BookModel,
} from './books.model.js';
import type { LiteraryWorkModel } from './literature.model.js';

/** A label in the locale, else English (always present). */
export function pickName(names: Names, locale: string): string {
  return names[locale] ?? names.en;
}

export function toTermModel(term: Term, locale: string): TermModel {
  return { slug: term.slug, name: pickName(term.names, locale) };
}

export function toStyleModel(term: Term, locale: string): StyleModel {
  return { slug: term.slug, name: pickName(term.names, locale), locale };
}

export function toKeywordModel(term: WeightedTerm, locale: string): Keyword {
  return {
    slug: term.slug,
    name: pickName(term.names, locale),
    weight: term.weight,
  };
}

export function toLanguageModel(
  language: CatalogLanguage,
  locale: string,
): Language {
  return { code: language.code, name: pickName(language.names, locale) };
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

/** Both ends set or both null (checked by the database). */
function yearRange(row: {
  yearFrom: number | null;
  yearTo: number | null;
  yearCirca: boolean;
}) {
  return row.yearFrom === null || row.yearTo === null
    ? null
    : { from: row.yearFrom, to: row.yearTo, circa: row.yearCirca };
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cursor = base64url(id): opaque to clients; ids are time-ordered, so it is the position. */
export function encodeIdCursor(id: string): string {
  return Buffer.from(id).toString('base64url');
}

/** @returns undefined for anything that is not a cursor we issued */
export function decodeIdCursor(cursor: string): string | undefined {
  const id = Buffer.from(cursor, 'base64url').toString('utf8');
  return UUID_RE.test(id) ? id : undefined;
}

/** Locales are ISO 639 codes; anything else is a client mistake. */
export const LOCALE_RE = /^[a-z]{2,3}$/;
