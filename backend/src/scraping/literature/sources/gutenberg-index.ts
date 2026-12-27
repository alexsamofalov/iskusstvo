import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.js';
import { csvRecords } from '../../csv.js';
import { RedisGzStore } from '../../redis-gz-store.js';
import type { SourceHttp } from '../../source-http.js';
import type { LiteraryKind } from '../literature-source.js';

/** Project Gutenberg's catalog of every ebook, as one CSV (some 20 MB), updated daily. */
export const GUTENBERG_CATALOG =
  'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv';
/** How long a built index is used before the catalog is read again. */
export const GUTENBERG_INDEX_TTL_DAYS = 30;

/** A person in the catalog's Authors column: "Tolstoy, Leo, graf, 1828-1910". */
export interface GutenbergPerson {
  name: string;
  birth: number | null;
  death: number | null;
}

/** An English text with an author, as the catalog lists it. */
export interface GutenbergBook {
  id: number;
  title: string;
  /** The authors proper: the catalog's people with no role. */
  authors: GutenbergPerson[];
  translators: GutenbergPerson[];
  subjects: string;
  /** The catalog's "Category: …" shelves, without the prefix: Novels, Poetry, Short Stories. */
  categories: string[];
}

export interface GutenbergIndex {
  builtAt: string;
  books: Record<string, GutenbergBook>;
  /** Book ids by the folded surname of each author proper (`foldName`). */
  bySurname: Record<string, number[]>;
}

/** Where the built index is kept, so every worker reads the catalog once a month. */
export abstract class GutenbergIndexStore {
  abstract load(): Promise<GutenbergIndex | undefined>;
  abstract save(index: GutenbergIndex): Promise<void>;
}

@Injectable()
export class RedisGutenbergIndexStore
  extends RedisGzStore<GutenbergIndex>
  implements GutenbergIndexStore
{
  constructor(config: ConfigService<Env, true>) {
    super(config, 'scraping:gutenberg-index:v1', GUTENBERG_INDEX_TTL_DAYS);
  }
}

/** Lower case, no accents, letters and digits only: for comparing names and titles. */
export function foldName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const YEARS =
  /^(?:approximately |active )?(\d+)\??(?: (BCE))?\s*-\s*(?:(\d+)\??(?: (BCE))?)?$/;

/** "Garnett, Constance, 1861-1946 [Translator]" → the person and their role, if any. */
export function parsePerson(
  text: string,
): { person: GutenbergPerson; role?: string } | undefined {
  const role = /\s*\[([^\]]+)\]\s*$/.exec(text);
  const parts = text
    .slice(0, role ? role.index : undefined)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return undefined;
  let birth: number | null = null;
  let death: number | null = null;
  const years = YEARS.exec(parts.at(-1)!);
  if (years) {
    parts.pop();
    const bce = (n: string, era?: string) => (era ? -Number(n) : Number(n));
    birth = bce(years[1]!, years[2] ?? years[4]);
    death = years[3] ? bce(years[3], years[4]) : null;
  }
  return {
    person: { name: parts.join(', '), birth, death },
    ...(role ? { role: role[1] } : {}),
  };
}

/** The novel or poem a catalog entry is, by its shelves and subjects; undefined for others. */
export function kindOfBook(book: GutenbergBook): LiteraryKind | undefined {
  const has = (c: string) => book.categories.includes(c);
  if (has('Plays/Films/Dramas') || /\bdrama\b/i.test(book.subjects))
    return undefined;
  if (
    has('Novels') ||
    has('Historical Novels') ||
    /novels in verse/i.test(book.subjects)
  )
    return 'novel';
  if (has('Poetry') || /\bpoe(?:try|ms)\b/i.test(book.subjects)) return 'poem';
  return undefined;
}

/** The catalog says the text was translated, whether or not it names the translator. */
export const isTranslation = (book: GutenbergBook) =>
  book.translators.length > 0 ||
  /translations into english/i.test(book.subjects);

/** Reads the catalog as it downloads, keeping English texts with an author proper. */
export async function buildGutenbergIndex(
  http: SourceHttp,
  now = new Date(),
): Promise<GutenbergIndex> {
  const books: Record<string, GutenbergBook> = {};
  const bySurname: Record<string, number[]> = {};
  for await (const row of csvRecords(http.chunks(GUTENBERG_CATALOG))) {
    if (row.Type !== 'Text' || row.Language !== 'en') continue;
    const id = Number(row['Text#']);
    if (!Number.isInteger(id)) continue;
    const people = (row.Authors ?? '')
      .split(';')
      .map((a) => parsePerson(a.trim()))
      .filter((p) => p !== undefined);
    const authors = people.filter((p) => !p.role).map((p) => p.person);
    if (!authors.length) continue;
    books[id] = {
      id,
      title: (row.Title ?? '').trim(),
      authors,
      translators: people
        .filter((p) => p.role === 'Translator')
        .map((p) => p.person),
      subjects: row.Subjects ?? '',
      categories: (row.Bookshelves ?? '')
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.startsWith('Category: '))
        .map((s) => s.slice('Category: '.length)),
    };
    for (const a of authors) {
      const surname = foldName(a.name.split(',')[0]!);
      if (surname) (bySurname[surname] ??= []).push(id);
    }
  }
  return { builtAt: now.toISOString(), books, bySurname };
}
