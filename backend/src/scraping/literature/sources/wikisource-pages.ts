import { Injectable } from '@nestjs/common';
import { SourceHttp } from '../../source-http.js';
import { WikidataClient } from '../../wikidata/wikidata.client.js';
import {
  LAST_TRANSLATOR_DEATH_YEAR,
  type LanguageRef,
  type WriterRef,
} from '../literature-source.js';
import type { WikidataWork } from '../writer-works.js';

const API = 'https://en.wikisource.org/w/api.php';
const SITE = 'https://en.wikisource.org/wiki/';
/** Titles per API request, and work ids per SPARQL query. */
const BATCH = 50;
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

export const underscores = (title: string) => title.replace(/ /g, '_');
export const wikisourcePageUrl = (title: string) =>
  `${SITE}${encodeURIComponent(underscores(title)).replace(/%2F/g, '/')}`;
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
  // {{translations}}, {{versions}}, and templates of that kind ({{ShakespeareSonnetVersions}}).
  if (
    /\{\{\s*[^|}]*?(?:translations|versions|disambiguation)\s*[|}]/i.test(
      wikitext,
    )
  ) {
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
export const free = (translators: readonly Translator[]) =>
  translators.length > 0 &&
  translators.every(
    (t) => t.death !== null && t.death <= LAST_TRANSLATOR_DEATH_YEAR,
  );

/**
 * The translators a page's text may be reused with: none for an English original, all of them
 * when every one is known and died by 1955; undefined when it may not be reused.
 */
export function reusableTranslators(
  page: WikisourcePage,
  writesEnglish: boolean,
): Translator[] | undefined {
  const english = page.work.language
    ? page.work.language.code === 'en'
    : writesEnglish;
  if (english) return [];
  const translators = page.translators ?? [];
  return free(translators) ? translators : undefined;
}

export const ENGLISH: LanguageRef = { code: 'en', name: 'English' };

/** Whether a writer wrote in English (or nobody recorded their languages). */
export const writesEnglish = (writer: WriterRef) =>
  writer.languages.length === 0 ||
  writer.languages.some((l) => l.code === 'en');

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) =>
    code[0] === '#'
      ? String.fromCodePoint(
          code[1] === 'x' || code[1] === 'X'
            ? parseInt(code.slice(2), 16)
            : Number(code.slice(1)),
        )
      : (ENTITIES[code.toLowerCase()] ?? all),
  );

/** The author a rendered page's header names, e.g. "Emily Dickinson". */
export function pageAuthor(html: string): string | undefined {
  const m = /id="ws-author"[^>]*>(.*?)<\/span>/is.exec(html);
  const name = m ? decode(m[1]!.replace(/<[^>]+>/g, '')).trim() : '';
  return name || undefined;
}

/**
 * The text of a rendered page's poems (its `<div class="poem">` blocks) as plain text: lines
 * kept, a blank line between stanzas, page numbers and footnote marks left out. Undefined when
 * the page has no poem block (prose, a table of contents).
 */
export function poemText(html: string): string | undefined {
  const clean = html
    .replace(/<(style|script)\b[^>]*>.*?<\/\1>/gis, '')
    .replace(
      /<span[^>]*class="[^"]*(?:pagenum|linenum)[^"]*"[^>]*>.*?<\/span>/gis,
      '',
    )
    .replace(/<sup[^>]*class="[^"]*reference[^"]*"[^>]*>.*?<\/sup>/gis, '');
  const blocks: string[] = [];
  const open = /<div[^>]*class="[^"]*\bpoem\b[^"]*"[^>]*>/gi;
  while (open.exec(clean)) {
    let depth = 1;
    const tag = /<(\/?)div\b[^>]*>/gi;
    tag.lastIndex = open.lastIndex;
    let end = clean.length;
    let t: RegExpExecArray | null;
    while ((t = tag.exec(clean))) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        end = t.index;
        break;
      }
    }
    blocks.push(clean.slice(open.lastIndex, end));
    open.lastIndex = end;
  }
  const text = blocks
    .map((b) =>
      decode(
        b
          .replace(/<br\s*\/?>\s*/gi, '\n')
          .replace(/<\/p>\s*/gi, '\n\n')
          .replace(/<[^>]+>/g, ''),
      )
        .replace(/\u00a0/g, ' ')
        .split('\n')
        .map((l) => l.replace(/\s+$/, ''))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    )
    .filter(Boolean)
    .join('\n\n');
  return text || undefined;
}

/**
 * English Wikisource pages of a writer's works, with their translators: what the Wikisource
 * sources (books, poem texts) share.
 */
@Injectable()
export class WikisourcePages {
  constructor(
    private readonly http: SourceHttp,
    private readonly wikidata: WikidataClient,
  ) {}

  /**
   * The poems on a page as plain text (see poemText), and the author its header names;
   * undefined when it has no poem.
   */
  async poemOf(
    title: string,
  ): Promise<{ text: string; author?: string } | undefined> {
    const url = `${API}?action=parse&format=json&formatversion=2&prop=text&disableeditsection=1&disablelimitreport=1&redirects=1&page=${encodeURIComponent(title)}`;
    const res = await this.http.json<{ parse?: { text?: string } }>(url);
    const html = res.parse?.text;
    const text = html ? poemText(html) : undefined;
    if (!text) return undefined;
    const author = pageAuthor(html!);
    return { text, ...(author ? { author } : {}) };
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
