import {
  MAX_PAGES,
  PAGE_PATTERN,
  parsePage,
  seedFor,
} from './for-you.service.js';

describe('the feed for you', () => {
  it('reads a page cursor, and refuses others', () => {
    expect(parsePage(null)).toBe(0);
    expect(parsePage(undefined)).toBe(0);
    expect(parsePage('7')).toBe(7);
    for (const bad of ['-1', '1.5', 'x', String(MAX_PAGES), '00000'])
      expect(() => parsePage(bad)).toThrow(/No such page/);
  });

  it('shuffles the same way all day, for each visitor', () => {
    const morning = new Date('2026-12-27T08:00:00Z');
    const evening = new Date('2026-12-27T22:00:00Z');
    expect(seedFor('u1', morning)).toBe(seedFor('u1', evening));
    expect(seedFor('u1', morning)).not.toBe(seedFor('u2', morning));
    expect(seedFor(null, morning)).toBe('guest:2026-12-27');
    expect(seedFor('u1', new Date('2026-12-28T08:00:00Z'))).not.toBe(
      seedFor('u1', morning),
    );
  });

  it('spaces a page as the salon does: mostly paintings', () => {
    expect(PAGE_PATTERN).toHaveLength(12);
    expect(PAGE_PATTERN.filter((k) => k === 'painting')).toHaveLength(8);
    expect(new Set(PAGE_PATTERN)).toEqual(
      new Set(['painting', 'track', 'poem', 'novel']),
    );
  });
});
