import { centuryYears, searchFilter, wordStart, workFilter } from './browse.js';

describe('browse filters', () => {
  it('knows the years of a century, either side of year 1', () => {
    expect(centuryYears(19)).toEqual([1801, 1900]);
    expect(centuryYears(1)).toEqual([1, 100]);
    expect(centuryYears(-1)).toEqual([-100, -1]);
    expect(centuryYears(-5)).toEqual([-500, -401]);
  });

  it('takes a country slug and a century, or refuses them', () => {
    expect(workFilter('france', 19)).toEqual({
      country: 'france',
      century: 19,
    });
    expect(workFilter(null, undefined)).toEqual({
      country: undefined,
      century: undefined,
    });
    expect(() => workFilter('France!', null)).toThrow('country');
    for (const century of [0, 22, -41])
      expect(() => workFilter(null, century)).toThrow('century');
  });

  it('searches text at the start of a word, taken literally', () => {
    // A Postgres pattern ([:alnum:] is POSIX): the integration tests run it.
    expect(wordStart('do')).toBe('(^|[^[:alnum:]])do');
    expect(wordStart('a.b(c')).toBe(String.raw`(^|[^[:alnum:]])a\.b\(c`);
  });

  it('takes an artist slug and words, or refuses them', () => {
    expect(searchFilter('claude-monet', '  water   lilies ')).toEqual({
      artist: 'claude-monet',
      text: 'water lilies',
    });
    expect(searchFilter(null, '   ')).toEqual({
      artist: undefined,
      text: undefined,
    });
    expect(() => searchFilter('Monet!', null)).toThrow('artist');
    expect(() => searchFilter(null, 'x'.repeat(81))).toThrow('80');
  });
});
