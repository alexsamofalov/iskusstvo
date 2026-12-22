import type { Candidate } from '../painters/painter-ranking.js';
import { selectWriters, WRITER_PROFILE } from './writer-ranking.js';

const c = (qid: string, sitelinks: number, works: number): Candidate => ({
  qid,
  name: qid,
  sitelinks,
  works,
  iso: 'GB',
  region: 'western-europe' as Candidate['region'],
});

describe('selectWriters', () => {
  it('ranks writers of every language by Wikipedia coverage, if they have three novels or poems', () => {
    const list = selectWriters(
      [
        c('Q9061', 300, 0), // Karl Marx: a writer with no novel or poem
        c('Q692', 280, 295), // Shakespeare
        c('Q7243', 250, 181), // Tolstoy
        c('Q1001', 90, 2),
      ],
      [],
      10,
    );
    expect(list.map((p) => [p.qid, p.rank])).toEqual([
      ['Q692', 1],
      ['Q7243', 2],
    ]);
  });

  it('asks Wikidata for writers, novelists and poets who died by 1955, counting novels and poems', () => {
    expect(WRITER_PROFILE.occupations).toEqual([
      'Q36180',
      'Q6625963',
      'Q49757',
    ]);
    expect(WRITER_PROFILE.candidateFilter).toContain('<= 1955');
    const query = WRITER_PROFILE.worksQuery('wd:Q7243');
    expect(query).toContain('{ ?w wdt:P31 ?k } UNION { ?w wdt:P7937 ?k }');
    expect(query).toContain('wd:Q8261 wd:Q5185279 wd:Q12106333 wd:Q37484');
  });
});
