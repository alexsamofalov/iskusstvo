import type { Candidate } from '../painters/painter-ranking.js';
import { COMPOSER_PROFILE, selectComposers } from './composer-ranking.js';

const c = (qid: string, sitelinks: number, works: number): Candidate => ({
  qid,
  name: qid,
  sitelinks,
  works,
  iso: 'DE',
  region: 'western-europe' as Candidate['region'],
});

describe('selectComposers', () => {
  const all = [
    c('Q5879', 281, 1), // Goethe: one song
    c('Q254', 275, 1107), // Mozart
    c('Q1339', 259, 1237), // Bach
    c('Q103767', 77, 83), // Charlie Parker
    c('Q7315', 193, 261), // Tchaikovsky
  ];

  it('ranks by Wikipedia coverage those with enough compositions', () => {
    const list = selectComposers(all, [], 10);
    expect(list.map((p) => [p.qid, p.rank, p.reason])).toEqual([
      ['Q254', 1, 'global'],
      ['Q1339', 2, 'global'],
      ['Q7315', 3, 'global'],
      ['Q103767', 4, 'global'],
    ]);
  });

  it('applies the exclude file and the limit, and keeps the curated', () => {
    const list = selectComposers(
      all,
      [{ qid: 'Q999', name: 'Someone', note: 'by hand', iso: 'AM' }],
      3,
      {
        excluded: [{ qid: 'Q103767', name: 'Charlie Parker', reason: 'jazz' }],
      },
    );
    expect(list.map((p) => p.qid)).toEqual(['Q254', 'Q1339', 'Q999']);
    expect(list[2]).toMatchObject({ reason: 'curated', note: 'by hand' });
  });

  it('asks Wikidata for composers who died by 1955, counting their compositions', () => {
    expect(COMPOSER_PROFILE.occupations).toEqual(['Q36834']);
    expect(COMPOSER_PROFILE.candidateFilter).toContain('<= 1955');
    expect(COMPOSER_PROFILE.worksQuery('wd:Q7315')).toContain('?w wdt:P86 ?a');
  });
});
