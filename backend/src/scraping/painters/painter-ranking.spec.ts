import type { WikidataClient } from '../wikidata/wikidata.client.js';
import {
  PainterRanking,
  selectPainters,
  voteCountry,
  type Candidate,
} from './painter-ranking.js';
import { regionOf } from './regions.js';

const c = (
  qid: string,
  sitelinks: number,
  works: number,
  iso: string,
): Candidate => ({
  qid,
  name: qid,
  sitelinks,
  works,
  iso,
  region: regionOf(iso),
});

describe('regionOf', () => {
  it('maps ISO codes to regions, case-insensitively', () => {
    expect(regionOf('FR')).toBe('western-europe');
    expect(regionOf('ru')).toBe('eastern-europe');
    expect(regionOf('JP')).toBe('east-asia');
    expect(regionOf('NG')).toBe('sub-saharan-africa');
    expect(regionOf('ZZ')).toBe('unknown');
    expect(regionOf(undefined)).toBe('unknown');
  });
});

describe('selectPainters', () => {
  // 2000 Western painters outrank everyone else.
  const western = Array.from({ length: 2000 }, (_, i) =>
    c(`Q${10_000 + i}`, 500 - i / 10, 20, 'FR'),
  );

  it('keeps regional places, ranks by sitelinks and numbers from 1', () => {
    const japanese = Array.from({ length: 200 }, (_, i) =>
      c(`Q${1000 + i}`, 30, 2, 'JP'),
    );
    const list = selectPainters([...western, ...japanese], [], 1000);
    expect(list).toHaveLength(1000);
    expect(list.filter((p) => p.region === 'east-asia')).toHaveLength(90);
    expect(list.map((p) => p.rank)).toEqual(
      Array.from({ length: 1000 }, (_, i) => i + 1),
    );
    expect(list[0]).toMatchObject({ qid: 'Q10000', reason: 'global' });
    expect(list.find((p) => p.region === 'east-asia')?.reason).toBe('region');
  });

  it('drops painters with too few works for their region', () => {
    const list = selectPainters(
      [c('Q1', 900, 4, 'FR'), c('Q2', 800, 1, 'CN'), c('Q3', 700, 5, 'FR')],
      [],
      10,
    );
    // Western Europe needs 5 works; elsewhere 1 is enough.
    expect(list.map((p) => p.qid)).toEqual(['Q2', 'Q3']);
  });

  it('gives unfilled regional places back to the global ranking', () => {
    const list = selectPainters([...western, c('Q5', 20, 1, 'KZ')], [], 1000);
    expect(list).toHaveLength(1000);
    expect(list.filter((p) => p.region === 'central-asia')).toHaveLength(1);
  });

  it('always includes the curated painters, even without data', () => {
    const list = selectPainters(
      western,
      [
        { qid: 'Q10005', name: 'Already there', note: 'n' },
        { qid: 'Q7', name: 'Shitao', note: 'Chinese master' },
      ],
      100,
    );
    expect(list).toHaveLength(100);
    expect(list.find((p) => p.qid === 'Q7')).toMatchObject({
      reason: 'curated',
      note: 'Chinese master',
      sitelinks: 0,
      rank: 100,
    });
    expect(list.find((p) => p.qid === 'Q10005')?.reason).toBe('curated');
  });
});

describe('voteCountry', () => {
  it('takes the country most signals agree on', () => {
    // A namesake birthplace in Colombia loses to Italy, where they were born and died.
    expect(voteCountry({ birth: 'CO IT', death: 'IT' })).toBe('IT');
    expect(voteCountry({ citizenship: 'FR', birth: 'BY' })).toBe('FR');
    expect(voteCountry({ historic: 'SU', birth: 'KZ' })).toBe('KZ');
    expect(voteCountry({ historic: 'SU' })).toBe('SU');
    expect(voteCountry({ capital: 'PT BR' })).toBe('PT');
    expect(voteCountry({ citizenship: '' })).toBeUndefined();
  });
});

describe('PainterRanking.fetchCandidates', () => {
  it('keeps candidates with paintings (and the curated ones) with their country', async () => {
    const sparql = vi
      .fn()
      // Candidates by sitelinks.
      .mockResolvedValueOnce([
        { a: 'Q1', links: '200' },
        { a: 'Q2', links: '150' },
      ])
      // Painting counts: Q2 has none.
      .mockResolvedValueOnce([{ a: 'Q1', n: '40' }])
      // Facts.
      .mockResolvedValueOnce([
        { a: 'Q1', name: 'Rembrandt', birth: 'NL', citizenship: '' },
        { a: 'Q7', mulName: 'Shitao', capital: 'CN' },
      ]);
    const ranking = new PainterRanking({ sparql } as unknown as WikidataClient);
    const progress = vi.fn();
    const found = await ranking.fetchCandidates(10, ['Q7'], progress);
    expect(found).toEqual([
      {
        qid: 'Q1',
        name: 'Rembrandt',
        sitelinks: 200,
        works: 40,
        iso: 'NL',
        region: 'western-europe',
      },
      {
        qid: 'Q7',
        name: 'Shitao',
        sitelinks: 0,
        works: 0,
        iso: 'CN',
        region: 'east-asia',
      },
    ]);
    expect(progress).toHaveBeenCalledWith(
      '3 candidates with more than 10 Wikipedia articles',
    );
  });
});
