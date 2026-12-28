import { centuryYears, workFilter } from './browse.js';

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
});
