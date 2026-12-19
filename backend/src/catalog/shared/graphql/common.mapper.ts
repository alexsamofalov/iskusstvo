import type { Names } from '../../../db/schema/index.js';
import type { CatalogLanguage, Term, WeightedTerm } from '../catalog.types.js';
import type {
  Keyword,
  Language,
  Term as TermModel,
  YearRange,
} from './common.model.js';

/** A label in the locale, else English (always present). */
export function pickName(names: Names, locale: string): string {
  return names[locale] ?? names.en;
}

export function toTermModel(term: Term, locale: string): TermModel {
  return { slug: term.slug, name: pickName(term.names, locale) };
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

/** Both ends set or both null (checked by the database). */
export function yearRange(row: {
  yearFrom: number | null;
  yearTo: number | null;
  yearCirca: boolean;
}): YearRange | null {
  return row.yearFrom === null || row.yearTo === null
    ? null
    : { from: row.yearFrom, to: row.yearTo, circa: row.yearCirca };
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
