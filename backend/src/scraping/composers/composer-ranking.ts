import {
  withFixes,
  type Candidate,
  type CuratedPainter,
  type PainterFixes,
  type RankedPainter,
  type RankingProfile,
} from '../painters/painter-ranking.js';
import { regionOf } from '../painters/regions.js';

/** Composer (Q36834). */
const COMPOSER = 'Q36834';
/**
 * The last year of death on the list: a composer who died later is likely still under
 * copyright somewhere (life + 70 years), and has few free recordings anyway.
 */
export const LAST_DEATH_YEAR = 1955;
/**
 * Compositions on Wikidata (P86) a composer needs: kings, poets and philosophers who are
 * called composers have a song or two, the masters dozens to hundreds.
 */
export const MIN_COMPOSITIONS = 5;

/** Composers who died by LAST_DEATH_YEAR, ranked by their compositions on Wikidata. */
export const COMPOSER_PROFILE: RankingProfile = {
  occupations: [COMPOSER],
  candidateFilter: `?a wdt:P570 ?died . FILTER(YEAR(?died) <= ${LAST_DEATH_YEAR})`,
  worksQuery: (values) => `
        SELECT ?a (COUNT(DISTINCT ?w) AS ?n) WHERE {
          VALUES ?a { ${values} }
          ?w wdt:P86 ?a .
        } GROUP BY ?a`,
  worksNoun: 'compositions',
};

/**
 * The composers of the list: the curated ones, then the rest by Wikipedia coverage, among those
 * with enough compositions; one global ranking, no regional places. Pure: the candidates come
 * from PainterRanking.fetchCandidates with COMPOSER_PROFILE.
 */
export function selectComposers(
  all: readonly Candidate[],
  curated: readonly CuratedPainter[],
  limit: number,
  fixes: PainterFixes = {},
): RankedPainter[] {
  return selectGlobal(all, curated, limit, fixes, MIN_COMPOSITIONS);
}

/**
 * One global ranking, no regional places: the curated people, then the rest by Wikipedia
 * coverage, among those with at least `minWorks` works. Composers and writers.
 */
export function selectGlobal(
  all: readonly Candidate[],
  curated: readonly CuratedPainter[],
  limit: number,
  fixes: PainterFixes,
  minWorks: number,
): RankedPainter[] {
  const candidates = withFixes(all, curated, fixes);
  const byQid = new Map(candidates.map((c) => [c.qid, c]));
  const chosen = new Map<string, Omit<RankedPainter, 'rank'>>();
  for (const c of curated) {
    if (chosen.size >= limit) break;
    chosen.set(c.qid, {
      ...(byQid.get(c.qid) ?? {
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
    .filter((c) => c.works >= minWorks)
    .toSorted(
      (a, b) => b.sitelinks - a.sitelinks || a.qid.localeCompare(b.qid),
    );
  for (const c of eligible) {
    if (chosen.size >= limit) break;
    if (!chosen.has(c.qid)) chosen.set(c.qid, { ...c, reason: 'global' });
  }
  return [...chosen.values()]
    .toSorted((a, b) => b.sitelinks - a.sitelinks || a.qid.localeCompare(b.qid))
    .map((c, i) => ({ ...c, rank: i + 1 }));
}
