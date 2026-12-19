import {
  badInput,
  checkLocale,
  checkYears,
  pageArgs,
  toConnection,
} from './catalog.args.js';
import {
  decodeIdCursor,
  encodeIdCursor,
  pickName,
  toKeywordModel,
  toLanguageModel,
  toTermModel,
} from './common.mapper.js';

const ID = '0193f000-0000-7000-8000-000000000001';

describe('common mappers', () => {
  it('picks the label in the locale, else English', () => {
    const names = { en: 'Baroque', ru: 'Барокко' };
    expect(pickName(names, 'ru')).toBe('Барокко');
    expect(pickName(names, 'de')).toBe('Baroque');
    expect(toTermModel({ slug: 'baroque', names }, 'ru')).toEqual({
      slug: 'baroque',
      name: 'Барокко',
    });
    expect(
      toKeywordModel(
        {
          slug: 'christmas',
          names: { en: 'Christmas', ru: 'Рождество' },
          weight: 3,
        },
        'ru',
      ),
    ).toEqual({ slug: 'christmas', name: 'Рождество', weight: 3 });
    expect(
      toLanguageModel({ code: 'nl', names: { en: 'Dutch' } }, 'ru'),
    ).toEqual({ code: 'nl', name: 'Dutch' });
  });
  it('round-trips id cursors and rejects anything else', () => {
    const cursor = encodeIdCursor(ID);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeIdCursor(cursor)).toBe(ID);
    expect(decodeIdCursor('garbage')).toBeUndefined();
    expect(
      decodeIdCursor(Buffer.from(`${ID}x`).toString('base64url')),
    ).toBeUndefined();
  });
});

describe('catalog args', () => {
  const codeOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return (error as { extensions?: { code?: string } }).extensions?.code;
    }
  };

  it('accepts ISO 639 locales only', () => {
    expect(checkLocale('ru')).toBe('ru');
    expect(checkLocale('haw')).toBe('haw');
    for (const bad of ['EN', 'en-US', 'english', ''])
      expect(codeOf(() => checkLocale(bad))).toBe('BAD_USER_INPUT');
  });

  it('validates page size and cursor', () => {
    expect(pageArgs(20, null)).toBeUndefined();
    expect(pageArgs(1, encodeIdCursor(ID))).toBe(ID);
    expect(codeOf(() => pageArgs(0, null))).toBe('BAD_USER_INPUT');
    expect(codeOf(() => pageArgs(101, null))).toBe('BAD_USER_INPUT');
    expect(() => pageArgs(10, 'nope')).toThrow('Invalid cursor');
    expect(() => badInput('x')).toThrow('x');
  });

  it('builds a connection with the last cursor', () => {
    expect(toConnection([{ id: ID }], true)).toEqual({
      edges: [{ cursor: encodeIdCursor(ID), node: { id: ID } }],
      pageInfo: { hasNextPage: true, endCursor: encodeIdCursor(ID) },
    });
    expect(toConnection([], false).pageInfo).toEqual({
      hasNextPage: false,
      endCursor: null,
    });
  });

  it('checks the year filter and drops nulls', () => {
    expect(checkYears(null)).toEqual({});
    expect(checkYears({ yearFrom: 1800, yearTo: null })).toEqual({
      yearFrom: 1800,
    });
    expect(codeOf(() => checkYears({ yearFrom: 1900, yearTo: 1800 }))).toBe(
      'BAD_USER_INPUT',
    );
  });
});
