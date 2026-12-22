import { Injectable } from '@nestjs/common';
import { SourceHttp } from '../../source-http.js';
import { WikidataClient } from '../../wikidata/wikidata.client.js';
import type { WorksPage } from '../../works/works-queue.js';
import {
  LAST_TRANSLATOR_DEATH_YEAR,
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

const API = 'https://en.wikisource.org/w/api.php';
const SITE = 'https://en.wikisource.org/wiki/';
/** Editions per page (each page is one job). */
const PAGE = 10;
/** Titles per API request, and work ids per SPARQL query. */
const BATCH = 50;
const CACHE_MS = 30 * 60 * 1000;
const CACHE_SIZE = 50;
/** A translator the header names as nobody in particular. */
const NOBODY =
  /^(?:unknown|anonymous|anon\.?|not mentioned|not stated|\?+|various)$/i;

/** A translator, with their year of death when known. */
export interface Translator {
  name: string;
  death: number | null;
}

/** A Wikisource page of one of the writer's works: an edition, or a list of them. */
export interface WikisourcePage {
  work: WikidataWork;
  title: string;
  /** From Wikidata (the edition's P655); undefined when it names none. */
  translators?: Translator[];
}

/** What a page's header says: a text with its translators, or a list of versions. */
export type PageHeader =
  | { type: 'text'; translators: string[] }
  | { type: 'list'; items: { title: string; translators: string[] }[] }
  | { type: 'none' };

const underscores = (title: string) => title.replace(/ /g, '_');
export const wikisourcePageUrl = (title: string) =>
  `${SITE}${encodeURIComponent(underscores(title)).replace(/%2F/g, '/')}`;
export const wsExportUrl = (title: string) =>
  `https://ws-export.wmcloud.org/?format=epub-3&lang=en&page=${encodeURIComponent(underscores(title))}`;

/**
 * "Smoke (Turgenev)" → "Smoke"; "Dream Tales and Prose Poems/Alms" → "Alms";
 * "Peasants (Chekhov/Garnett)" → "Peasants".
 */
export function bookTitle(title: string): string {
  const bare = title.replace(/\s*\([^)]*\)\s*$/, '');
  return (bare.split('/').at(-1) ?? bare).trim();
}

/** The people an Author link or a plain name gives: "[[Author:Aylmer Maude|Aylmer]] and …". */
export function namesIn(text: string): string[] {
  const links = [...text.matchAll(/\[\[\s*Author:([^|\]]+)/gi)].map((m) =>
    m[1]!.trim(),
  );
  if (links.length) return links;
  return text
    .replace(/\[\[|\]\]|'''?|<[^>]+>|\{\{[^}]*\}\}/g, '')
    .split(/,|\band\b|&/)
    .map((s) => s.trim())
    .filter((s) => s && !NOBODY.test(s));
}

/** Reads the first section of a page: its header's translator, or its list of versions. */
export function parseHeader(wikitext: string): PageHeader {
  if (/\{\{\s*(?:translations|versions|disambiguation)\b/i.test(wikitext)) {
    const items: { title: string; translators: string[] }[] = [];
    for (const line of wikitext.split('\n')) {
      if (!line.startsWith('*')) continue;
      const link =
        /\[\[(?!\s*(?:Author|Portal|Category|File|Image|w|wikipedia|:)\s*:)([^|\]#]+)/i.exec(
          line,
        );
      if (!link) continue;
      const by = /translated by(.*)$/i.exec(line);
      items.push({
        title: link[1]!.trim(),
        translators: by ? namesIn(by[1]!) : [],
      });
    }
    return { type: 'list', items };
  }
  if (!/\{\{\s*header\b/i.test(wikitext)) return { type: 'none' };
  const line = /^\s*\|\s*translator\s*=(.*)$/im.exec(wikitext);
  return { type: 'text', translators: line ? namesIn(line[1]!) : [] };
}

/** Every translator is known and died by 1955. */
const free = (translators: readonly Translator[]) =>
  translators.length > 0 &&
  translators.every(
    (t) => t.death !== null && t.death <= LAST_TRANSLATOR_DEATH_YEAR,
  );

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
    private readonly http: SourceHttp,
    private readonly wikidata: WikidataClient,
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
      const pages = await this.expand(await this.pagesOf(works));
      editions = toEditions(pages, works, { ...writer, languages }, taken);
    }
    if (this.cache.size >= CACHE_SIZE)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(writer.artistId, { at: Date.now(), editions });
    return editions;
  }

  /** The en.wikisource pages of the works and of their editions (P629), with translators. */
  async pagesOf(works: readonly WikidataWork[]): Promise<WikisourcePage[]> {
    const byQid = new Map(works.map((w) => [w.qid, w]));
    const pages: WikisourcePage[] = [];
    for (let i = 0; i < works.length; i += BATCH) {
      const values = works
        .slice(i, i + BATCH)
        .map((w) => `wd:${w.qid}`)
        .join(' ');
      const rows = await this.wikidata.sparql(`
        SELECT ?w ?page (GROUP_CONCAT(DISTINCT ?tr; separator="|") AS ?trs) WHERE {
          VALUES ?w { ${values} }
          { ?page schema:about ?w ; schema:isPartOf <https://en.wikisource.org/> . }
          UNION
          { ?e wdt:P629 ?w . ?page schema:about ?e ; schema:isPartOf <https://en.wikisource.org/> .
            OPTIONAL { ?e wdt:P655 ?t .
              OPTIONAL { ?t rdfs:label ?tl FILTER(lang(?tl) = "en") }
              OPTIONAL { ?t wdt:P570 ?td }
              BIND(CONCAT(COALESCE(STR(?tl), "?"), "@", COALESCE(STR(YEAR(?td)), "")) AS ?tr) } }
        } GROUP BY ?w ?page`);
      for (const r of rows) {
        const work = byQid.get(r.w!);
        if (!work || !r.page?.startsWith(SITE)) continue;
        const translators = (r.trs ?? '')
          .split('|')
          .filter(Boolean)
          .map((t) => {
            const [name, died] = t.split('@');
            return { name: name!, death: died ? Number(died) : null };
          });
        pages.push({
          work,
          title: decodeURIComponent(r.page.slice(SITE.length)).replace(
            /_/g,
            ' ',
          ),
          ...(translators.length ? { translators } : {}),
        });
      }
    }
    return pages;
  }

  /**
   * Reads the pages' headers: a list of versions becomes its versions, and a page Wikidata
   * gives no translator gets its header's (or its book's, for a page inside one), with their
   * years from their Author pages.
   */
  async expand(pages: readonly WikisourcePage[]): Promise<WikisourcePage[]> {
    const root = (t: string) => t.split('/')[0]!;
    const headers = await this.headers(
      pages.flatMap((p) => [p.title, root(p.title)]),
    );
    const named: { page: WikisourcePage; names: string[] }[] = [];
    const out: WikisourcePage[] = [];
    for (const page of pages) {
      const header = headers.get(page.title) ?? { type: 'none' as const };
      if (header.type === 'list') {
        for (const item of header.items)
          named.push({
            page: { work: page.work, title: item.title },
            names: item.translators,
          });
        continue;
      }
      if (page.translators) {
        out.push(page);
        continue;
      }
      const own = header.type === 'text' ? header.translators : [];
      const book = headers.get(root(page.title));
      const names = own.length
        ? own
        : book?.type === 'text'
          ? book.translators
          : [];
      named.push({ page, names });
    }
    // A listed version must exist; one the list names no translator for takes its header's.
    const listed = await this.headers(
      named.filter((n) => !headers.has(n.page.title)).map((n) => n.page.title),
    );
    for (let i = named.length - 1; i >= 0; i--) {
      const { page, names } = named[i]!;
      if (headers.has(page.title)) continue;
      const header = listed.get(page.title);
      if (!header) named.splice(i, 1);
      else if (!names.length && header.type === 'text')
        named[i] = { page, names: header.translators };
    }
    const deaths = await this.deathYears(named.flatMap((n) => n.names));
    for (const { page, names } of named)
      out.push({
        ...page,
        ...(names.length
          ? {
              translators: names.map((name) => ({
                name,
                death: deaths.get(name) ?? null,
              })),
            }
          : {}),
      });
    return out;
  }

  /**
   * The first section of each page, parsed; redirects and normalized titles followed. A page
   * that does not exist is not in the map.
   */
  private async headers(
    titles: readonly string[],
  ): Promise<Map<string, PageHeader>> {
    const unique = [...new Set(titles)];
    const result = new Map<string, PageHeader>();
    for (let i = 0; i < unique.length; i += BATCH) {
      const batch = unique.slice(i, i + BATCH);
      const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main&rvsection=0&titles=${encodeURIComponent(batch.join('|'))}`;
      const res = await this.http.json<{
        query?: {
          normalized?: { from: string; to: string }[];
          redirects?: { from: string; to: string }[];
          pages?: {
            title: string;
            missing?: boolean;
            revisions?: { slots?: { main?: { content?: string } } }[];
          }[];
        };
      }>(url);
      const q = res.query ?? {};
      const content = new Map(
        (q.pages ?? [])
          .filter((p) => !p.missing)
          .map((p) => [p.title, p.revisions?.[0]?.slots?.main?.content ?? '']),
      );
      const follow = (t: string) => {
        let title = t;
        for (const step of [q.normalized ?? [], q.redirects ?? []])
          title = step.find((s) => s.from === title)?.to ?? title;
        return title;
      };
      for (const t of batch) {
        const text = content.get(follow(t));
        if (text !== undefined) result.set(t, parseHeader(text));
      }
    }
    return result;
  }

  /** Death years of translators by name, from their Author pages' Wikidata items. */
  private async deathYears(
    names: readonly string[],
  ): Promise<Map<string, number | null>> {
    const unique = [...new Set(names)];
    const items = new Map<string, string>();
    for (let i = 0; i < unique.length; i += BATCH) {
      const batch = unique.slice(i, i + BATCH);
      const url = `${API}?action=query&format=json&formatversion=2&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=${encodeURIComponent(batch.map((n) => `Author:${n}`).join('|'))}`;
      const res = await this.http.json<{
        query?: {
          normalized?: { from: string; to: string }[];
          redirects?: { from: string; to: string }[];
          pages?: { title: string; pageprops?: { wikibase_item?: string } }[];
        };
      }>(url);
      const q = res.query ?? {};
      const itemOf = new Map(
        (q.pages ?? []).map((p) => [p.title, p.pageprops?.wikibase_item]),
      );
      for (const name of batch) {
        let title = `Author:${name}`;
        for (const step of [q.normalized ?? [], q.redirects ?? []])
          title = step.find((s) => s.from === title)?.to ?? title;
        const item = itemOf.get(title);
        if (item) items.set(name, item);
      }
    }
    const deaths = new Map<string, number | null>();
    const qids = [...new Set(items.values())];
    const died = new Map<string, number>();
    for (let i = 0; i < qids.length; i += BATCH) {
      const rows = await this.wikidata.sparql(`
        SELECT ?t (MAX(YEAR(?d)) AS ?year) WHERE {
          VALUES ?t { ${qids
            .slice(i, i + BATCH)
            .map((q) => `wd:${q}`)
            .join(' ')} }
          ?t wdt:P570 ?d .
        } GROUP BY ?t`);
      for (const r of rows) died.set(r.t!, Number(r.year));
    }
    for (const name of unique) {
      const item = items.get(name);
      deaths.set(name, item ? (died.get(item) ?? null) : null);
    }
    return deaths;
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
