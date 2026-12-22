import { Injectable } from '@nestjs/common';
import type { WorksPage } from '../../works/works-queue.js';
import type {
  LiteratureSource,
  ScrapedEdition,
  TextEdition,
  WriterRef,
} from '../literature-source.js';
import {
  scrapedWorkOf,
  WriterWorks,
  type WikidataWork,
} from '../writer-works.js';
import { mainLanguage, sharesName } from './gutenberg.source.js';
import {
  bookTitle,
  ENGLISH,
  reusableTranslators,
  WikisourcePages,
  wikisourcePageUrl,
  writesEnglish,
  type WikisourcePage,
} from './wikisource-pages.js';

/** Poem texts per page (each page is one job). */
const PAGE = 10;
const CACHE_MS = 30 * 60 * 1000;
const CACHE_SIZE = 50;

/** A page that may give a poem's English text, with what it would be filed as. */
export interface PoemCandidate {
  page: WikisourcePage;
  edition: Omit<TextEdition, 'text'>;
}

/**
 * A writer's single poems (Wikidata items of kind poem, not collections or epics) as text, from
 * their English Wikisource pages: the original when the writer wrote in English, else a
 * translation whose translators are all known and died by 1955. One text per poem, the best
 * known poems first; a page with no poem block in it (prose, a contents page) gives none, and
 * neither does a page whose header names another author.
 * These are kept as the poems' texts, with no book and no file.
 */
@Injectable()
export class WikisourcePoemsSource implements LiteratureSource {
  readonly id = 'wikisource-poems';
  private readonly cache = new Map<
    string,
    { at: number; candidates: PoemCandidate[] }
  >();

  constructor(
    private readonly pages: WikisourcePages,
    private readonly works: WriterWorks,
  ) {}

  /**
   * Reads candidates from the cursor until a page of texts is found: pages with no poem in
   * them don't count, so a writer's run doesn't stop on a stretch of them.
   */
  async editionsBy(
    writer: WriterRef,
    cursor?: string,
  ): Promise<WorksPage<ScrapedEdition>> {
    const candidates = await this.candidatesOf(writer);
    let next = Number(cursor ?? 0) || 0;
    const items: ScrapedEdition[] = [];
    while (items.length < PAGE && next < candidates.length) {
      const { page, edition } = candidates[next++]!;
      const poem = await this.pages.poemOf(page.title);
      // A page Wikidata links to the writer's work can be someone else's poem: the original
      // of a poem they translated (Mickiewicz's "Konrad Wallenrod" for Pushkin).
      if (!poem || (poem.author && !sharesName(poem.author, writer))) continue;
      items.push({ ...edition, text: poem.text });
    }
    return {
      items,
      ...(next < candidates.length ? { next: String(next) } : {}),
    };
  }

  private async candidatesOf(writer: WriterRef): Promise<PoemCandidate[]> {
    const cached = this.cache.get(writer.artistId);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.candidates;
    const qid = writer.wikidataId;
    let candidates: PoemCandidate[] = [];
    if (qid) {
      const [works, languages] = await Promise.all([
        this.works.of(qid),
        writer.languages.length
          ? writer.languages
          : this.works.languagesOf(qid),
      ]);
      const poems = works.filter((w) => w.singlePoem);
      const pages = await this.pages.expand(await this.pages.pagesOf(poems));
      candidates = toPoemCandidates(pages, works, { ...writer, languages });
    }
    if (this.cache.size >= CACHE_SIZE)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(writer.artistId, { at: Date.now(), candidates });
    return candidates;
  }
}

/**
 * The pages free to reuse as poem texts, one per poem and one poem per page (two items can
 * share a page), best-known poems first.
 */
export function toPoemCandidates(
  pages: readonly WikisourcePage[],
  works: readonly WikidataWork[],
  writer: WriterRef,
): PoemCandidate[] {
  const english = writesEnglish(writer);
  const original = mainLanguage(works, writer);
  const seen = new Set<string>();
  const candidates: PoemCandidate[] = [];
  const ordered = pages.toSorted(
    (a, b) =>
      works.indexOf(a.work) - works.indexOf(b.work) ||
      Number(a.title.includes('/')) - Number(b.title.includes('/')) ||
      a.title.localeCompare(b.title),
  );
  for (const page of ordered) {
    if (seen.has(page.work.qid) || seen.has(page.title)) continue;
    if (!reusableTranslators(page, english)) continue;
    const language = page.work.language ?? (english ? ENGLISH : original);
    if (!language) continue;
    seen.add(page.work.qid).add(page.title);
    const title =
      page.work.title === page.work.qid
        ? bookTitle(page.title)
        : page.work.title;
    candidates.push({
      page,
      edition: {
        record: {
          source: 'wikisource',
          externalId: `en:${page.title}`,
          url: wikisourcePageUrl(page.title),
        },
        work: scrapedWorkOf(page.work, 'poem', language, title),
        languageCode: 'en',
        title,
      },
    });
  }
  return candidates;
}
