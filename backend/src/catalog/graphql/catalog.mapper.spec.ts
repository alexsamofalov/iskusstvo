import type {
  LocalizedArtist,
  LocalizedPainting,
} from '../catalog.repository.js';
import {
  badInput,
  checkLocale,
  pageArgs,
  toConnection,
} from '../shared/graphql/catalog.args.js';
import {
  toArtistModel,
  toPaintingModel,
  toStyleModel,
} from './catalog.mapper.js';
import {
  decodeIdCursor,
  encodeIdCursor,
  pickName,
  toKeywordModel,
  toLanguageModel,
  toTermModel,
} from '../shared/graphql/common.mapper.js';

const ID = '0193f000-0000-7000-8000-000000000001';
const date = new Date('2026-12-18T10:00:00Z');

const painting = (
  overrides: Partial<LocalizedPainting> = {},
): LocalizedPainting => ({
  id: ID,
  slug: 'pearl',
  name: 'Girl with a Pearl Earring',
  description: null,
  yearFrom: 1665,
  yearTo: 1665,
  yearCirca: true,
  imageId: null,
  createdAt: date,
  updatedAt: date,
  ...overrides,
});

describe('catalog mapper', () => {
  it('keeps the locale on a style for its nested art types', () => {
    expect(
      toStyleModel({ slug: 'baroque', names: { en: 'Baroque' } }, 'ru'),
    ).toEqual({ slug: 'baroque', name: 'Baroque', locale: 'ru' });
  });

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

  it('maps an artist and keeps the locale for nested fields', () => {
    const row: LocalizedArtist = {
      id: ID,
      slug: 'johannes-vermeer',
      name: 'Ян Вермеер',
      biography: null,
      birthYear: 1632,
      deathYear: 1675,
      createdAt: date,
      updatedAt: date,
    };
    expect(toArtistModel(row, 'ru')).toEqual({
      id: ID,
      slug: 'johannes-vermeer',
      name: 'Ян Вермеер',
      biography: null,
      birthYear: 1632,
      deathYear: 1675,
      locale: 'ru',
    });
  });

  it('maps painting years to a range, or null when undated', () => {
    expect(toPaintingModel(painting(), 'en').year).toEqual({
      from: 1665,
      to: 1665,
      circa: true,
    });
    expect(
      toPaintingModel(painting({ yearFrom: null, yearTo: null }), 'en').year,
    ).toBeNull();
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
});
