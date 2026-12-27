import {
  LAST_DEATH_YEAR,
  selectGlobal,
} from '../composers/composer-ranking.js';
import type {
  Candidate,
  CuratedPainter,
  PainterFixes,
  RankedPainter,
  RankingProfile,
} from '../painters/painter-ranking.js';

/** Writer, novelist, poet. */
const WRITER_OCCUPATIONS = ['Q36180', 'Q6625963', 'Q49757'];
/**
 * Novel, poem, poetry collection, epic poem: the kinds of works the catalog keeps. Wikidata
 * gives them as the item's class (P31), or, for a "literary work", as its form (P7937). A
 * subclass path (P279*) instead times out quietly, with too few results.
 */
export const LITERARY_KINDS = ['Q8261', 'Q5185279', 'Q12106333', 'Q37484'];
/**
 * Novels and poems on Wikidata (P50) a writer needs: philosophers, historians and journalists
 * who are called writers have none, the novelists and poets several.
 */
export const MIN_LITERARY_WORKS = 3;
/**
 * Wikipedia editions a candidate needs: some 3,000 writers who died by 1955 have more than 30,
 * enough for a list of a few hundred (more than 10 gives 13,000, slow to count).
 */
export const WRITER_MIN_SITELINKS = 30;

/** Writers of any language who died by 1955, ranked by Wikipedia coverage. */
export const WRITER_PROFILE: RankingProfile = {
  occupations: WRITER_OCCUPATIONS,
  candidateFilter: `?a wdt:P570 ?died . FILTER(YEAR(?died) <= ${LAST_DEATH_YEAR})`,
  worksQuery: (values) => `
        SELECT ?a (COUNT(DISTINCT ?w) AS ?n) WHERE {
          VALUES ?a { ${values} } VALUES ?k { ${LITERARY_KINDS.map((q) => `wd:${q}`).join(' ')} }
          ?w wdt:P50 ?a . { ?w wdt:P31 ?k } UNION { ?w wdt:P7937 ?k }
        } GROUP BY ?a`,
  worksNoun: 'novels and poems',
};

/**
 * The writers of the list: one worldwide ranking (books are scraped in English, translated or
 * not), the curated first, then by Wikipedia coverage among those with enough novels and poems.
 */
export function selectWriters(
  all: readonly Candidate[],
  curated: readonly CuratedPainter[],
  limit: number,
  fixes: PainterFixes = {},
): RankedPainter[] {
  return selectGlobal(all, curated, limit, fixes, MIN_LITERARY_WORKS);
}
