import { Injectable, Logger } from '@nestjs/common';
import { WikidataClient } from '../wikidata/wikidata.client.js';
import { MIN_WORKS, REGION_QUOTAS, regionOf, type Region } from './regions.js';

/** A painter considered for the list. */
export interface Candidate {
  qid: string;
  name: string;
  /** Wikipedia editions with an article: the popularity measure. */
  sitelinks: number;
  /** Paintings (scrolls, prints, miniatures, icons…) with an image on Wikidata. */
  works: number;
  /**
   * ISO 3166-1 alpha-2 of a present-day country: of citizenship, else of the birth place, the
   * death place, the capital of the state they lived in; else a dissolved state's code (SU).
   */
  iso?: string;
  region: Region;
}

/** A painter on the list. */
export interface RankedPainter extends Candidate {
  /** 1 is the most popular. */
  rank: number;
  reason: 'global' | 'region' | 'curated';
  /** Why a curated painter was added by hand. */
  note?: string;
}

export interface CuratedPainter {
  qid: string;
  name: string;
  note: string;
}

/**
 * Occupations of candidates: painter, printmaker. Calligrapher alone brings in emperors and
 * poets; the calligrapher-painters of East Asia are painters on Wikidata too, or curated.
 */
const OCCUPATIONS = ['Q1028181', 'Q11569986'];
/**
 * What counts as a painting: painting, hanging scroll, handscroll, woodblock and woodcut
 * prints, print, miniature, album leaf, icon. East Asian and Persian works are rarely typed
 * "painting".
 */
export const ARTWORK_TYPES = [
  'Q3305213',
  'Q2188827',
  'Q5647631',
  'Q28913685',
  'Q18219090',
  'Q11060274',
  'Q282129',
  'Q28104579',
  'Q132137',
];
const BATCH = 80;
/**
 * A country's ISO code, or that of the country it is part of: Wikidata's "Netherlands" (Q55)
 * has none, the Kingdom of the Netherlands has NL.
 */
const MODERN_ISO = 'wdt:P361?/wdt:P297';
/** Dissolved states (the Dutch Republic, the Soviet Union) say little about the region today. */
const NOT_DISSOLVED = (v: string) => `FILTER NOT EXISTS { ?${v} wdt:P576 [] }`;

/**
 * Picks the painters of the list: Wikidata's painters ranked by sitelinks, with enough
 * paintings to be painters, global top first and per-region places so every part of the world
 * is in it, plus the curated ones. Pure: see `fetchCandidates` for the data.
 */
export function selectPainters(
  candidates: readonly Candidate[],
  curated: readonly CuratedPainter[],
  limit: number,
): RankedPainter[] {
  const byQid = new Map(candidates.map((c) => [c.qid, c]));
  const chosen = new Map<string, Omit<RankedPainter, 'rank'>>();
  for (const c of curated) {
    const found = byQid.get(c.qid);
    if (chosen.size >= limit) break;
    chosen.set(c.qid, {
      ...(found ?? {
        qid: c.qid,
        name: c.name,
        sitelinks: 0,
        works: 0,
        region: 'unknown',
      }),
      reason: 'curated',
      note: c.note,
    });
  }

  const eligible = candidates
    .filter((c) => c.works >= (MIN_WORKS[c.region] ?? MIN_WORKS.default))
    .toSorted(
      (a, b) => b.sitelinks - a.sitelinks || a.qid.localeCompare(b.qid),
    );

  const scale = limit / 1000;
  for (const [region, quota] of Object.entries(REGION_QUOTAS) as [
    Region,
    number,
  ][]) {
    const places = Math.round(quota * scale);
    let have = [...chosen.values()].filter((c) => c.region === region).length;
    for (const c of eligible) {
      if (have >= places || chosen.size >= limit) break;
      if (c.region !== region || chosen.has(c.qid)) continue;
      chosen.set(c.qid, { ...c, reason: 'region' });
      have++;
    }
  }

  // The global ranking fills the rest; regional picks that would rank anyway count as global.
  for (const c of eligible) {
    if (chosen.size >= limit) break;
    if (!chosen.has(c.qid)) chosen.set(c.qid, { ...c, reason: 'global' });
  }
  const globalCut = eligible
    .slice(0, Math.round(600 * scale))
    .map((c) => c.qid);
  for (const qid of globalCut) {
    const c = chosen.get(qid);
    if (c?.reason === 'region') c.reason = 'global';
  }

  return [...chosen.values()]
    .toSorted((a, b) => b.sitelinks - a.sitelinks || a.qid.localeCompare(b.qid))
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

const COUNTRY_WEIGHTS = {
  citizenship: 3,
  birth: 2,
  death: 1,
  capital: 1,
  historic: 0.5,
};

/**
 * The country that most signals agree on, each signal holding space-separated ISO codes:
 * Wikidata sometimes links a namesake place (a Genoa in Colombia) or a state with several
 * capitals over time, so no one signal is trusted alone. Ties go to the earlier signal.
 */
export function voteCountry(
  signals: Partial<Record<keyof typeof COUNTRY_WEIGHTS, string>>,
): string | undefined {
  const votes = new Map<string, number>();
  let order = 0;
  const first = new Map<string, number>();
  for (const [signal, weight] of Object.entries(COUNTRY_WEIGHTS)) {
    for (const iso of (
      signals[signal as keyof typeof COUNTRY_WEIGHTS] ?? ''
    ).split(/\s+/)) {
      if (!iso) continue;
      votes.set(iso, (votes.get(iso) ?? 0) + weight);
      if (!first.has(iso)) first.set(iso, order++);
    }
  }
  return [...votes.entries()].toSorted(
    (a, b) => b[1] - a[1] || first.get(a[0])! - first.get(b[0])!,
  )[0]?.[0];
}

/** Reads the candidates from Wikidata: a few hundred SPARQL queries, paced (a few minutes). */
@Injectable()
export class PainterRanking {
  private readonly logger = new Logger(PainterRanking.name);

  constructor(private readonly wikidata: WikidataClient) {}

  async fetchCandidates(
    minSitelinks: number,
    extraQids: readonly string[] = [],
    progress: (line: string) => void = (l) => this.logger.log(l),
  ): Promise<Candidate[]> {
    const sitelinks = new Map<string, number>();
    const rows = await this.wikidata.sparql(`
      SELECT ?a ?links WHERE {
        VALUES ?o { ${OCCUPATIONS.map((q) => `wd:${q}`).join(' ')} }
        ?a wdt:P106 ?o ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .
        FILTER(?links > ${minSitelinks})
      }`);
    for (const r of rows) sitelinks.set(r.a!, Number(r.links));
    for (const qid of extraQids) if (!sitelinks.has(qid)) sitelinks.set(qid, 0);
    const qids = [...sitelinks.keys()];
    progress(
      `${qids.length} candidates with more than ${minSitelinks} Wikipedia articles`,
    );

    const works = new Map<string, number>();
    const types = ARTWORK_TYPES.map((q) => `wd:${q}`).join(' ');
    for (let i = 0; i < qids.length; i += BATCH) {
      const values = qids
        .slice(i, i + BATCH)
        .map((q) => `wd:${q}`)
        .join(' ');
      const counted = await this.wikidata.sparql(`
        SELECT ?a (COUNT(DISTINCT ?p) AS ?n) WHERE {
          VALUES ?a { ${values} } VALUES ?t { ${types} }
          ?p wdt:P170 ?a ; wdt:P31 ?t ; wdt:P18 ?img .
        } GROUP BY ?a`);
      for (const r of counted) works.set(r.a!, Number(r.n));
      if ((i / BATCH) % 10 === 0)
        progress(
          `counted paintings of ${Math.min(i + BATCH, qids.length)}/${qids.length}`,
        );
    }

    const keep = qids.filter(
      (q) => (works.get(q) ?? 0) > 0 || extraQids.includes(q),
    );
    const facts = new Map<string, { name: string; iso?: string }>();
    for (let i = 0; i < keep.length; i += BATCH) {
      const values = keep
        .slice(i, i + BATCH)
        .map((q) => `wd:${q}`)
        .join(' ');
      const rows = await this.wikidata.sparql(`
        SELECT ?a (SAMPLE(?en) AS ?name) (SAMPLE(?mul) AS ?mulName)
          (GROUP_CONCAT(DISTINCT ?c) AS ?citizenship) (GROUP_CONCAT(DISTINCT ?b) AS ?birth)
          (GROUP_CONCAT(DISTINCT ?d) AS ?death) (GROUP_CONCAT(DISTINCT ?k) AS ?capital)
          (GROUP_CONCAT(DISTINCT ?h) AS ?historic) WHERE {
          VALUES ?a { ${values} }
          OPTIONAL { ?a rdfs:label ?en FILTER(lang(?en) = "en") }
          OPTIONAL { ?a rdfs:label ?mul FILTER(lang(?mul) = "mul") }
          OPTIONAL { ?a wdt:P27 ?cc . ?cc ${MODERN_ISO} ?c . ${NOT_DISSOLVED('cc')} }
          OPTIONAL { ?a wdt:P19/wdt:P17 ?bc . ?bc ${MODERN_ISO} ?b . ${NOT_DISSOLVED('bc')} }
          OPTIONAL { ?a wdt:P20/wdt:P17 ?dc . ?dc ${MODERN_ISO} ?d . ${NOT_DISSOLVED('dc')} }
          OPTIONAL { ?a wdt:P27/wdt:P36/wdt:P17 ?kc . ?kc ${MODERN_ISO} ?k . ${NOT_DISSOLVED('kc')} }
          OPTIONAL { ?a wdt:P27/wdt:P297 ?h }
        } GROUP BY ?a`);
      for (const r of rows)
        facts.set(r.a!, {
          name: r.name || r.mulName || r.a!,
          iso: voteCountry({
            citizenship: r.citizenship,
            birth: r.birth,
            death: r.death,
            capital: r.capital,
            historic: r.historic,
          }),
        });
    }
    progress(`${keep.length} candidates have paintings on Wikidata`);

    return keep.map((qid) => {
      const f = facts.get(qid);
      return {
        qid,
        name: f?.name ?? qid,
        sitelinks: sitelinks.get(qid) ?? 0,
        works: works.get(qid) ?? 0,
        iso: f?.iso,
        region: regionOf(f?.iso),
      };
    });
  }
}
