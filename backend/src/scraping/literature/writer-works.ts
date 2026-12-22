import { Injectable } from '@nestjs/common';
import { WikidataClient } from '../wikidata/wikidata.client.js';
import { LITERARY_KINDS } from '../writers/writer-ranking.js';
import type {
  LanguageRef,
  LiteraryKind,
  ScrapedWork,
} from './literature-source.js';
import { foldName } from './sources/gutenberg-index.js';

const NOVEL = 'Q8261';
const POEM = 'Q5185279';

/** A writer's novel or poem on Wikidata. */
export interface WikidataWork {
  qid: string;
  kind: LiteraryKind;
  /** English label; the item id when it has none. */
  title: string;
  /** Folded English label and aliases, for matching a source's title. */
  names: string[];
  language?: LanguageRef;
  /** First publication, else inception. */
  year?: number;
  sitelinks: number;
  /** Project Gutenberg ebooks of the work or of its editions (P2034). */
  gutenbergIds: number[];
  /** Part of another work (P361), as a sonnet of a sequence is. */
  partOf?: true;
  /** One poem (Wikidata's only kind for it is poem): not a collection, not an epic. */
  singlePoem?: true;
}

/** "v. 1/5", "Volume 3", "Part II" and what follows: one volume of a longer work. */
export const VOLUME =
  /\b(?:v|vol|volume|part|book|tome)\s+(?:\d+|[ivxlc]+)\b.*$/;

/**
 * A title without its subtitle, volume and leading article, folded:
 * "The Cossacks: A Tale…" → "cossacks", "Les Misérables, v. 1/5: Fantine" → "les miserables".
 */
export function titleKey(title: string): string {
  const main = title.split(/\r?\n|[:;]| — | - |\(/)[0] ?? title;
  return foldName(main)
    .replace(VOLUME, '')
    .trim()
    .replace(/^(?:the|a|an) /, '');
}

/**
 * The keys a source's title may match a work by, most exact first: the whole title, the part
 * before its first comma ("Divine Comedy, Longfellow's Translation, Hell"), and that without
 * its author ("The Divine Comedy by Dante, Illustrated").
 */
export function titleKeys(title: string): string[] {
  const head = title.split(',')[0] ?? '';
  const keys = [
    titleKey(title),
    titleKey(head),
    titleKey(head.replace(/ by .*$/i, '')),
  ];
  return [...new Set(keys.filter(Boolean))];
}

/**
 * The novels and poems (by class or by form, as the writer ranking counts them) of a writer,
 * most-linked first: one SPARQL query.
 */
@Injectable()
export class WriterWorks {
  constructor(private readonly wikidata: WikidataClient) {}

  /** The languages a writer wrote in: their writing languages (P6886), else P1412. */
  async languagesOf(writerQid: string): Promise<LanguageRef[]> {
    const rows = await this.wikidata.sparql(`
      SELECT ?p ?code (SAMPLE(?name) AS ?label) WHERE {
        VALUES ?p { wdt:P6886 wdt:P1412 }
        wd:${writerQid} ?p ?l . ?l wdt:P218 ?code .
        OPTIONAL { ?l rdfs:label ?name FILTER(lang(?name) = "en") }
      } GROUP BY ?p ?code`);
    const writing = rows.filter((r) => r.p!.endsWith('P6886'));
    return (writing.length ? writing : rows).map((r) => ({
      code: r.code!,
      name: r.label || r.code!,
    }));
  }

  async of(writerQid: string): Promise<WikidataWork[]> {
    const kinds = LITERARY_KINDS.map((q) => `wd:${q}`).join(' ');
    const rows = await this.wikidata.sparql(`
      SELECT ?w (GROUP_CONCAT(DISTINCT STRAFTER(STR(?k), "entity/"); separator="|") AS ?kinds)
        (SAMPLE(?label) AS ?title) (GROUP_CONCAT(DISTINCT ?alias; separator="|") AS ?aliases)
        (SAMPLE(?code) AS ?lang) (SAMPLE(?langName) AS ?langLabel) (MAX(?links) AS ?sitelinks)
        (GROUP_CONCAT(DISTINCT ?pg; separator="|") AS ?pgs)
        (MIN(YEAR(?pub)) AS ?published) (MIN(YEAR(?made)) AS ?inception)
        (SAMPLE(?parent) AS ?whole)
      WHERE {
        VALUES ?k { ${kinds} }
        ?w wdt:P50 wd:${writerQid} . { ?w wdt:P31 ?k } UNION { ?w wdt:P7937 ?k }
        ?w wikibase:sitelinks ?links .
        OPTIONAL { ?w rdfs:label ?label FILTER(lang(?label) = "en") }
        OPTIONAL { ?w skos:altLabel ?alias FILTER(lang(?alias) = "en") }
        OPTIONAL { ?w wdt:P407 ?l . ?l wdt:P218 ?code .
                   OPTIONAL { ?l rdfs:label ?langName FILTER(lang(?langName) = "en") } }
        OPTIONAL { { ?w wdt:P2034 ?pg } UNION { ?e wdt:P629 ?w ; wdt:P2034 ?pg } }
        OPTIONAL { ?w wdt:P577 ?pub }
        OPTIONAL { ?w wdt:P571 ?made }
        OPTIONAL { ?w wdt:P361 ?parent }
      } GROUP BY ?w`);
    return rows
      .map((r): WikidataWork => {
        const title = r.title || r.w!;
        const year = Number(r.published || r.inception);
        return {
          qid: r.w!,
          // An epic poem Wikidata also calls a novel (the Divine Comedy) is a poem.
          kind: (r.kinds ?? '').split('|').every((k) => k === NOVEL)
            ? 'novel'
            : 'poem',
          title,
          names: [
            ...new Set(
              [title, ...(r.aliases ?? '').split('|')]
                .filter(Boolean)
                .map(titleKey)
                .filter(Boolean),
            ),
          ],
          ...(r.lang
            ? { language: { code: r.lang, name: r.langLabel || r.lang } }
            : {}),
          ...(Number.isFinite(year) && (r.published || r.inception)
            ? { year }
            : {}),
          sitelinks: Number(r.sitelinks ?? 0),
          gutenbergIds: (r.pgs ?? '')
            .split('|')
            .map(Number)
            .filter((n) => Number.isInteger(n) && n > 0),
          ...(r.whole ? { partOf: true as const } : {}),
          ...((r.kinds ?? '').split('|').every((k) => k === POEM)
            ? { singlePoem: true as const }
            : {}),
        };
      })
      .toSorted(
        (a, b) => b.sitelinks - a.sitelinks || a.qid.localeCompare(b.qid),
      );
  }
}

/** A writer's Wikidata work as the work of a scraped edition. */
export function scrapedWorkOf(
  work: WikidataWork,
  kind: LiteraryKind,
  language: LanguageRef,
  fallbackTitle: string,
): ScrapedWork {
  return {
    record: {
      source: 'wikidata',
      externalId: work.qid,
      url: `https://www.wikidata.org/wiki/${work.qid}`,
    },
    kind,
    titles: { en: work.title === work.qid ? fallbackTitle : work.title },
    language,
    ...(work.year !== undefined
      ? { years: { from: work.year, to: work.year } }
      : {}),
  };
}
