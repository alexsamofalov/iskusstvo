import { Injectable, Logger } from '@nestjs/common';
import { SourceHttp } from '../../source-http.js';
import type { WorksPage } from '../../works/works-queue.js';
import {
  LAST_TRANSLATOR_DEATH_YEAR,
  type LiteratureSource,
  type ScrapedEdition,
  type ScrapedWork,
  type WriterRef,
} from '../literature-source.js';
import {
  titleKey,
  scrapedWorkOf,
  titleKeys,
  VOLUME,
  WriterWorks,
  type WikidataWork,
} from '../writer-works.js';
import {
  buildGutenbergIndex,
  foldName,
  GutenbergIndexStore,
  isTranslation,
  kindOfBook,
  type GutenbergBook,
  type GutenbergIndex,
  type GutenbergPerson,
} from './gutenberg-index.js';
import type { LanguageRef } from '../literature-source.js';
import { editionKey } from '../translators.js';

const SITE = 'https://www.gutenberg.org';
/** Editions per page (each page is one job). */
const PAGE = 10;
/** Gutenberg's life years and Wikidata's differ by a year or two (BCE, old calendars). */
const YEAR_SLACK = 2;
/** Name particles that say nothing of who a person is. */
const PARTICLES = new Set([
  'de',
  'da',
  'del',
  'der',
  'van',
  'von',
  'la',
  'le',
  'du',
  'di',
  'ibn',
  'al',
]);
/** How long a writer's matched editions are kept for their next pages. */
const CACHE_MS = 30 * 60 * 1000;
const CACHE_SIZE = 50;

export const gutenbergEpubUrl = (id: number) =>
  `${SITE}/cache/epub/${id}/pg${id}-images-3.epub`;
export const gutenbergPageUrl = (id: number) => `${SITE}/ebooks/${id}`;

const words = (name: string) =>
  foldName(name)
    .split(' ')
    .filter((w) => w.length >= 3 && !PARTICLES.has(w));

const near = (a: number | null, b: number | null) =>
  a === null || b === null || Math.abs(a - b) <= YEAR_SLACK;

/** A name shares a word (not a particle like "de" or "von") with one of the writer's names. */
export function sharesName(name: string, writer: WriterRef): boolean {
  const theirs = new Set(words(name));
  return Object.values(writer.names).some((n) =>
    words(n ?? '').some((w) => theirs.has(w)),
  );
}

/** The catalog's author is the writer: a shared name word, and the same life years. */
export function isWriter(person: GutenbergPerson, writer: WriterRef): boolean {
  if (writer.deathYear === null || person.death === null) return false;
  if (
    !near(person.death, writer.deathYear) ||
    !near(person.birth, writer.birthYear)
  )
    return false;
  return sharesName(person.name, writer);
}

/** Every translator is named and died by 1955. */
export const translatorsFree = (book: GutenbergBook) =>
  book.translators.length > 0 &&
  book.translators.every(
    (t) => t.death !== null && t.death <= LAST_TRANSLATOR_DEATH_YEAR,
  );

/**
 * A writer's English ebooks from the Project Gutenberg catalog: novels and poems (by the
 * writer's Wikidata works, else by the catalog's shelves), originals, and translations whose
 * translators are all named and died by 1955. Works with a Wikidata item come first, the
 * most linked first; then the catalog's other novels and poems, oldest ebook first.
 */
@Injectable()
export class GutenbergSource implements LiteratureSource {
  readonly id = 'gutenberg';
  private readonly logger = new Logger(GutenbergSource.name);
  private index?: Promise<GutenbergIndex>;
  private readonly cache = new Map<
    string,
    { at: number; editions: ScrapedEdition[]; keys: Set<string> }
  >();

  constructor(
    private readonly http: SourceHttp,
    private readonly store: GutenbergIndexStore,
    private readonly works: WriterWorks,
  ) {}

  async editionsBy(
    writer: WriterRef,
    cursor?: string,
  ): Promise<WorksPage<ScrapedEdition>> {
    const offset = Number(cursor ?? 0) || 0;
    const editions = await this.editionsOf(writer);
    const end = offset + PAGE;
    return {
      items: editions.slice(offset, end),
      ...(end < editions.length ? { next: String(end) } : {}),
    };
  }

  /** The editions a writer has here, by `editionKey`: another source leaves them out. */
  async editionKeys(writer: WriterRef): Promise<Set<string>> {
    await this.editionsOf(writer);
    return this.cache.get(writer.artistId)!.keys;
  }

  private async editionsOf(writer: WriterRef): Promise<ScrapedEdition[]> {
    const cached = this.cache.get(writer.artistId);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.editions;
    const qid = writer.wikidataId;
    const [index, works, languages] = await Promise.all([
      this.loadIndex(),
      qid ? this.works.of(qid) : [],
      writer.languages.length || !qid
        ? writer.languages
        : this.works.languagesOf(qid),
    ]);
    const keys = new Set<string>();
    const editions = matchEditions(
      booksBy(index, writer),
      works,
      { ...writer, languages },
      keys,
    );
    if (this.cache.size >= CACHE_SIZE)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(writer.artistId, { at: Date.now(), editions, keys });
    return editions;
  }

  private loadIndex(): Promise<GutenbergIndex> {
    this.index ??= (async () => {
      const stored = await this.store.load();
      if (stored) return stored;
      this.logger.log('Reading the Project Gutenberg catalog (once a month)');
      const built = await buildGutenbergIndex(this.http);
      await this.store.save(built);
      return built;
    })().catch((error: unknown) => {
      this.index = undefined;
      throw error;
    });
    return this.index;
  }
}

/** The catalog's books by the writer, as an author proper. */
export function booksBy(
  index: GutenbergIndex,
  writer: WriterRef,
): GutenbergBook[] {
  const mine = new Set(
    Object.values(writer.names).flatMap((n) => words(n ?? '')),
  );
  const ids = new Set<number>();
  for (const [surname, books] of Object.entries(index.bySurname))
    if (surname.split(' ').some((w) => mine.has(w)))
      for (const id of books) ids.add(id);
  return [...ids]
    .map((id) => index.books[id]!)
    .filter((b) => b.authors.some((a) => isWriter(a, writer)))
    .toSorted((a, b) => a.id - b.id);
}

/**
 * The writer's books that are novels or poems free to reuse, as editions: matched to a
 * Wikidata work by its Gutenberg ids, else by title.
 */
export function matchEditions(
  books: readonly GutenbergBook[],
  works: readonly WikidataWork[],
  writer: WriterRef,
  /** Filled with the edition keys taken (`editionKey`), for the other sources. */
  keys?: Set<string>,
): ScrapedEdition[] {
  const byId = new Map<number, WikidataWork>();
  const byTitle = new Map<string, WikidataWork>();
  for (const w of works) {
    for (const id of w.gutenbergIds) if (!byId.has(id)) byId.set(id, w);
    for (const n of w.names) if (!byTitle.has(n)) byTitle.set(n, w);
  }
  const writesEnglish =
    writer.languages.length === 0 ||
    writer.languages.some((l) => l.code === 'en');
  const original = mainLanguage(works, writer);
  /** One edition per work and translators: another of the same is a duplicate. */
  const seen = new Set<string>();
  const ranked: { order: number; edition: ScrapedEdition }[] = [];
  // Of two editions of a work, the complete one is kept: "Complete" first, then a title that
  // names no volume, then a volume.
  const wholeness = (b: GutenbergBook) =>
    /\bcomplete\b/i.test(b.title) ? 0 : VOLUME.test(foldName(b.title)) ? 2 : 1;
  for (const book of books.toSorted(
    (a, b) => wholeness(a) - wholeness(b) || a.id - b.id,
  )) {
    const work =
      byId.get(book.id) ??
      titleKeys(book.title)
        .map((k) => byTitle.get(k))
        .find(Boolean);
    // Wikidata calls the Divine Comedy a novel; a catalog that shelves it as poetry wins.
    const shelved = kindOfBook(book);
    const kind = shelved === 'poem' ? 'poem' : (work?.kind ?? shelved);
    if (!kind) continue;
    const translated =
      isTranslation(book) ||
      (work?.language ? work.language.code !== 'en' : !writesEnglish);
    if (translated && !translatorsFree(book)) continue;
    const edition = editionKey(
      work?.qid ?? `${kind}:${titleKey(book.title)}`,
      book.translators.map((t) => t.name),
    );
    if (seen.has(edition)) continue;
    seen.add(edition);
    keys?.add(edition);
    const [title, ...rest] = book.title
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const page = gutenbergPageUrl(book.id);
    const record = {
      source: 'gutenberg',
      externalId: String(book.id),
      url: page,
    };
    const language = work?.language
      ? work.language
      : translated
        ? original
        : { code: 'en', name: 'English' };
    if (!language) continue;
    const scrapedWork: ScrapedWork = work
      ? scrapedWorkOf(work, kind, language, title!)
      : { record, kind, titles: { en: title! }, language };
    ranked.push({
      order: work ? works.indexOf(work) : works.length + book.id,
      edition: {
        record,
        work: scrapedWork,
        languageCode: 'en',
        title: title!,
        ...(rest.length ? { subtitle: rest.join(' ') } : {}),
        document: {
          url: gutenbergEpubUrl(book.id),
          license: 'pd',
          credit: 'Project Gutenberg',
          pageUrl: page,
        },
      },
    });
  }
  return ranked.toSorted((a, b) => a.order - b.order).map((r) => r.edition);
}

/**
 * The language a writer's works are in, when a work doesn't say: the most common one of their
 * Wikidata works, else the first of their writing languages other than English.
 */
export function mainLanguage(
  works: readonly WikidataWork[],
  writer: WriterRef,
): LanguageRef | undefined {
  const counts = new Map<string, { language: LanguageRef; n: number }>();
  for (const w of works)
    if (w.language && w.language.code !== 'en') {
      const c = counts.get(w.language.code) ?? { language: w.language, n: 0 };
      c.n++;
      counts.set(w.language.code, c);
    }
  const top = [...counts.values()].toSorted((a, b) => b.n - a.n)[0];
  return top?.language ?? writer.languages.find((l) => l.code !== 'en');
}
