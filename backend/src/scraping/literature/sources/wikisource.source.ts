import { Injectable } from '@nestjs/common';
import type { WorksPage } from '../../works/works-queue.js';
import {
  type LanguageRef,
  type LiteratureSource,
  type ScrapedEdition,
  type WriterRef,
} from '../literature-source.js';
import { editionKey } from '../translators.js';
import {
  scrapedWorkOf,
  WriterWorks,
  type WikidataWork,
} from '../writer-works.js';
import { GutenbergSource, mainLanguage } from './gutenberg.source.js';
import {
  bookTitle,
  free,
  underscores,
  WikisourcePages,
  wikisourcePageUrl,
  type WikisourcePage,
} from './wikisource-pages.js';

/** Editions per page (each page is one job). */
const PAGE = 10;
const CACHE_MS = 30 * 60 * 1000;
const CACHE_SIZE = 50;

export const wsExportUrl = (title: string) =>
  `https://ws-export.wmcloud.org/?format=epub-3&lang=en&page=${encodeURIComponent(underscores(title))}`;

/**
 * A writer's novels and poems on English Wikisource, as epubs made by ws-export: the pages of
 * their Wikidata works and of the works' editions, and the versions a work's "translations"
 * page lists. A translation needs every translator known (Wikidata, else the page's header)
 * and dead by 1955. An edition Project Gutenberg has (same work and translators) is left out;
 * so is a second page of one, a listed page that does not exist, and a poem that is only a
 * page inside a collection or part of a sequence (one of Shakespeare's sonnets). The
 * best-known works come first, whole books before pages inside collections.
 */
@Injectable()
export class WikisourceSource implements LiteratureSource {
  readonly id = 'wikisource';
  private readonly cache = new Map<
    string,
    { at: number; editions: ScrapedEdition[] }
  >();

  constructor(
    private readonly pages: WikisourcePages,
    private readonly works: WriterWorks,
    private readonly gutenberg: GutenbergSource,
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

  private async editionsOf(writer: WriterRef): Promise<ScrapedEdition[]> {
    const cached = this.cache.get(writer.artistId);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.editions;
    const qid = writer.wikidataId;
    let editions: ScrapedEdition[] = [];
    if (qid) {
      const [works, languages, taken] = await Promise.all([
        this.works.of(qid),
        writer.languages.length
          ? writer.languages
          : this.works.languagesOf(qid),
        this.gutenberg.editionKeys(writer),
      ]);
      const pages = await this.pages.expand(await this.pages.pagesOf(works));
      editions = toEditions(pages, works, { ...writer, languages }, taken);
    }
    if (this.cache.size >= CACHE_SIZE)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(writer.artistId, { at: Date.now(), editions });
    return editions;
  }
}

/** The pages free to reuse as editions, one per work and translators, best first. */
export function toEditions(
  pages: readonly WikisourcePage[],
  works: readonly WikidataWork[],
  writer: WriterRef,
  taken: ReadonlySet<string>,
): ScrapedEdition[] {
  const writesEnglish =
    writer.languages.length === 0 ||
    writer.languages.some((l) => l.code === 'en');
  const original = mainLanguage(works, writer);
  const seen = new Set(taken);
  const editions: ScrapedEdition[] = [];
  const ordered = pages.toSorted(
    (a, b) =>
      works.indexOf(a.work) - works.indexOf(b.work) ||
      Number(a.title.includes('/')) - Number(b.title.includes('/')) ||
      a.title.localeCompare(b.title),
  );
  for (const page of ordered) {
    const english = page.work.language
      ? page.work.language.code === 'en'
      : writesEnglish;
    const translators = english ? [] : (page.translators ?? []);
    if (!english && !free(translators)) continue;
    // A poem that is only a page inside a collection, or part of a sequence, is too short
    // to be a book.
    if (
      page.work.kind === 'poem' &&
      (page.title.includes('/') || page.work.partOf)
    )
      continue;
    const key = editionKey(
      page.work.qid,
      translators.map((t) => t.name),
    );
    if (seen.has(key)) continue;
    seen.add(key);
    const language: LanguageRef | undefined =
      page.work.language ??
      (english ? { code: 'en', name: 'English' } : original);
    if (!language) continue;
    const title = bookTitle(page.title);
    const url = wikisourcePageUrl(page.title);
    editions.push({
      record: { source: 'wikisource', externalId: `en:${page.title}`, url },
      work: scrapedWorkOf(page.work, page.work.kind, language, title),
      languageCode: 'en',
      title,
      document: {
        url: wsExportUrl(page.title),
        license: 'pd',
        credit: 'Wikisource',
        pageUrl: url,
      },
    });
  }
  return editions;
}
