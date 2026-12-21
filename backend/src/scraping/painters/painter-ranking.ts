import { Injectable, Logger } from '@nestjs/common';
import { ARTWORK_TYPES } from '../wikidata/vocabulary.js';
import { WikidataClient, type SparqlRow } from '../wikidata/wikidata.client.js';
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
  /** Their country (ISO 3166-1 alpha-2) when Wikidata's data gives a wrong one or none. */
  iso?: string;
}

/**
 * A painter's country by art history, where Wikidata's facts point elsewhere: van Dyck died in
 * London but was Flemish. Wikidata has no "national school".
 */
export interface CountryOverride {
  qid: string;
  name: string;
  iso: string;
  why: string;
}

/** Someone Wikidata calls a painter who is famous for something else (a king, a novelist). */
export interface ExcludedPainter {
  qid: string;
  name: string;
  reason: string;
}

/**
 * Occupations of candidates: painter, printmaker. Calligrapher alone brings in emperors and
 * poets; the calligrapher-painters of East Asia are painters on Wikidata too, or curated.
 * Printmakers stay candidates (Wikidata calls some painters only that), but the ranking counts
 * paintings alone (ARTWORK_TYPES has no prints): a printmaker without them falls off the list.
 */
const PAINTER_OCCUPATIONS = ['Q1028181', 'Q11569986'];
const BATCH = 80;

/** Who a ranking considers, and how it counts their works: painters, composers. */
export interface RankingProfile {
  /** Occupations (P106) of the candidates. */
  occupations: readonly string[];
  /** More SPARQL patterns on a candidate ?a, e.g. a date of death. */
  candidateFilter?: string;
  /** A query binding ?a and its number of works ?n, for the candidates in `values`. */
  worksQuery: (values: string) => string;
  /** What the works are, for progress lines: "paintings". */
  worksNoun: string;
}

/** Painters, ranked by the paintings with an image they have on Wikidata. */
export const PAINTER_PROFILE: RankingProfile = {
  occupations: PAINTER_OCCUPATIONS,
  worksQuery: (values) => `
        SELECT ?a (COUNT(DISTINCT ?p) AS ?n) WHERE {
          VALUES ?a { ${values} } VALUES ?t { ${ARTWORK_TYPES.map((q) => `wd:${q}`).join(' ')} }
          ?p wdt:P170 ?a ; wdt:P31 ?t ; wdt:P18 ?img .
        } GROUP BY ?a`,
  worksNoun: 'paintings',
};
/** The smallest batch a failing query is split down to before the ranking gives up. */
const MIN_SPLIT = 5;
/**
 * A country's ISO code, or that of the country it is part of: Wikidata's "Netherlands" (Q55)
 * has none, the Kingdom of the Netherlands has NL.
 */
const MODERN_ISO = 'wdt:P361?/wdt:P297';
/** Dissolved states (the Dutch Republic, the Soviet Union) say little about the region today. */
const NOT_DISSOLVED = (v: string) => `FILTER NOT EXISTS { ?${v} wdt:P576 [] }`;

/** The corrections of the hand-kept files: who is left out, and countries set by hand. */
export interface PainterFixes {
  excluded?: readonly ExcludedPainter[];
  countries?: readonly CountryOverride[];
}

/**
 * Applies the hand-kept files to painters: the excluded are dropped, and a country set by hand
 * (in the curated or the countries file) replaces Wikidata's, with its region.
 */
export function withFixes<
  T extends { qid: string; iso?: string | null; region: Region },
>(
  painters: readonly T[],
  curated: readonly CuratedPainter[],
  fixes: PainterFixes,
): T[] {
  const skip = new Set((fixes.excluded ?? []).map((e) => e.qid));
  const fixed = new Map([
    ...curated.filter((c) => c.iso).map((c) => [c.qid, c.iso!] as const),
    ...(fixes.countries ?? []).map((o) => [o.qid, o.iso] as const),
  ]);
  return painters
    .filter((p) => !skip.has(p.qid))
    .map((p) => {
      const iso = fixed.get(p.qid);
      return iso ? { ...p, iso, region: regionOf(iso) } : p;
    });
}

/**
 * Picks the painters of the list: Wikidata's painters ranked by sitelinks, with enough
 * paintings to be painters, global top first and per-region places so every part of the world
 * is in it, plus the curated ones. Pure: see `fetchCandidates` for the data.
 */
export function selectPainters(
  all: readonly Candidate[],
  curated: readonly CuratedPainter[],
  limit: number,
  fixes: PainterFixes = {},
): RankedPainter[] {
  const candidates = withFixes(all, curated, fixes);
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
        iso: c.iso,
        region: regionOf(c.iso),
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

/** Where each country signal comes from: a SPARQL pattern binding ?iso for painter ?a. */
const COUNTRY_SIGNALS = {
  citizenship: `?a wdt:P27 ?x . ?x ${MODERN_ISO} ?iso . ${NOT_DISSOLVED('x')}`,
  death: `?a wdt:P20/wdt:P17 ?x . ?x ${MODERN_ISO} ?iso . ${NOT_DISSOLVED('x')}`,
  birth: `?a wdt:P19/wdt:P17 ?x . ?x ${MODERN_ISO} ?iso . ${NOT_DISSOLVED('x')}`,
  work: `?a wdt:P937/wdt:P17? ?x . ?x ${MODERN_ISO} ?iso . ${NOT_DISSOLVED('x')}`,
  capital: `?a wdt:P27/wdt:P36/wdt:P17 ?x . ?x ${MODERN_ISO} ?iso . ${NOT_DISSOLVED('x')}`,
  historic: `?a wdt:P27/wdt:P297 ?iso .`,
};
type CountrySignal = keyof typeof COUNTRY_SIGNALS;

const COUNTRY_WEIGHTS = {
  citizenship: 2,
  death: 2,
  birth: 2,
  work: 1.5,
  capital: 1,
  historic: 0.5,
};

/**
 * The country that most signals agree on, each signal holding space-separated ISO codes and
 * its weight shared among them (three citizenships count as one). No one signal is trusted
 * alone: Wikidata links namesake places (a Genoa in Colombia) and states with several capitals,
 * a birth place says little of where a painter worked (Rubens, born in Germany, was Flemish),
 * and a citizenship can be a province's state (Friedrich, of Swedish Pomerania). Where they
 * died and worked tip it. Ties go to the earlier signal.
 */
export function voteCountry(
  signals: Partial<Record<keyof typeof COUNTRY_WEIGHTS, string>>,
): string | undefined {
  const votes = new Map<string, number>();
  let order = 0;
  const first = new Map<string, number>();
  for (const [signal, weight] of Object.entries(COUNTRY_WEIGHTS)) {
    const codes = [
      ...new Set(
        (signals[signal as keyof typeof COUNTRY_WEIGHTS] ?? '')
          .split(/\s+/)
          .filter(Boolean),
      ),
    ];
    for (const iso of codes) {
      votes.set(iso, (votes.get(iso) ?? 0) + weight / codes.length);
      if (!first.has(iso)) first.set(iso, order++);
    }
  }
  return [...votes.entries()].toSorted(
    (a, b) => b[1] - a[1] || first.get(a[0])! - first.get(b[0])!,
  )[0]?.[0];
}

/**
 * Reads the candidates from Wikidata: a few hundred SPARQL queries, paced (a few minutes).
 * Painters by default; another profile ranks other people (composers).
 */
@Injectable()
export class PainterRanking {
  private readonly logger = new Logger(PainterRanking.name);

  constructor(private readonly wikidata: WikidataClient) {}

  async fetchCandidates(
    minSitelinks: number,
    extraQids: readonly string[] = [],
    progress: (line: string) => void = (l) => this.logger.log(l),
    profile: RankingProfile = PAINTER_PROFILE,
  ): Promise<Candidate[]> {
    const sitelinks = new Map<string, number>();
    const rows = await this.wikidata.sparql(`
      SELECT ?a ?links WHERE {
        VALUES ?o { ${profile.occupations.map((q) => `wd:${q}`).join(' ')} }
        ?a wdt:P106 ?o ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?links .
        FILTER(?links > ${minSitelinks})${profile.candidateFilter ? `\n        ${profile.candidateFilter}` : ''}
      }`);
    for (const r of rows) sitelinks.set(r.a!, Number(r.links));
    for (const qid of extraQids) if (!sitelinks.has(qid)) sitelinks.set(qid, 0);
    const qids = [...sitelinks.keys()];
    progress(
      `${qids.length} candidates with more than ${minSitelinks} Wikipedia articles`,
    );

    const works = new Map<string, number>();
    for (let i = 0; i < qids.length; i += BATCH) {
      const counted = await this.inHalves(
        qids.slice(i, i + BATCH),
        profile.worksQuery,
      );
      for (const r of counted) works.set(r.a!, Number(r.n));
      if ((i / BATCH) % 10 === 0)
        progress(
          `counted ${profile.worksNoun} of ${Math.min(i + BATCH, qids.length)}/${qids.length}`,
        );
    }

    const keep = qids.filter(
      (q) => (works.get(q) ?? 0) > 0 || extraQids.includes(q),
    );
    const facts = new Map<string, { name: string; iso?: string }>();
    for (let i = 0; i < keep.length; i += BATCH) {
      const batch = keep.slice(i, i + BATCH);
      const names = await this.inHalves(
        batch,
        (values) => `
        SELECT ?a (SAMPLE(?en) AS ?name) (SAMPLE(?mul) AS ?mulName) WHERE {
          VALUES ?a { ${values} }
          OPTIONAL { ?a rdfs:label ?en FILTER(lang(?en) = "en") }
          OPTIONAL { ?a rdfs:label ?mul FILTER(lang(?mul) = "mul") }
        } GROUP BY ?a`,
      );
      // One query per signal: together their OPTIONALs multiply into a timeout.
      const signals: Partial<Record<CountrySignal, Map<string, string[]>>> = {};
      for (const [signal, pattern] of Object.entries(COUNTRY_SIGNALS) as [
        CountrySignal,
        string,
      ][]) {
        const rows = await this.inHalves(
          batch,
          (values) =>
            `SELECT DISTINCT ?a ?iso WHERE { VALUES ?a { ${values} } ${pattern} }`,
        );
        const byPainter = new Map<string, string[]>();
        for (const r of rows)
          byPainter.set(r.a!, [...(byPainter.get(r.a!) ?? []), r.iso!]);
        signals[signal] = byPainter;
      }
      const nameOf = new Map(names.map((r) => [r.a!, r.name || r.mulName]));
      for (const qid of batch)
        facts.set(qid, {
          name: nameOf.get(qid) || qid,
          iso: voteCountry(
            Object.fromEntries(
              Object.entries(signals).map(([k, m]) => [
                k,
                (m.get(qid) ?? []).join(' '),
              ]),
            ),
          ),
        });
    }
    progress(`${keep.length} candidates have ${profile.worksNoun} on Wikidata`);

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

  /**
   * Runs a query for a batch of candidates; when it fails (Wikidata times out on some heavy
   * batches, retries included), runs it again for each half, down to MIN_SPLIT of them.
   */
  private async inHalves(
    qids: readonly string[],
    query: (values: string) => string,
  ): Promise<SparqlRow[]> {
    try {
      return await this.wikidata.sparql(
        query(qids.map((q) => `wd:${q}`).join(' ')),
      );
    } catch (error) {
      if (qids.length <= MIN_SPLIT) throw error;
      const half = Math.ceil(qids.length / 2);
      this.logger.warn(
        `Query for ${qids.length} candidates failed (${(error as Error).message}): splitting it`,
      );
      return [
        ...(await this.inHalves(qids.slice(0, half), query)),
        ...(await this.inHalves(qids.slice(half), query)),
      ];
    }
  }
}
