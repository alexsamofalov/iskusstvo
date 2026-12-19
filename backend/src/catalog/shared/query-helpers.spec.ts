import { PgDialect } from 'drizzle-orm/pg-core';
import { paintings } from '../../db/schema/index.js';
import { groupBy, pageOf, strip, yearsOverlap } from './query-helpers.js';

const dialect = new PgDialect();
const sqlOf = (query: Parameters<PgDialect['sqlToQuery']>[0]) =>
  dialect.sqlToQuery(query);

describe('catalog query helpers', () => {
  it('groupBy keeps the row order and gives every id a list', () => {
    const rows = [
      { owner: 'b', v: 1 },
      { owner: 'a', v: 2 },
      { owner: 'b', v: 3 },
      { owner: 'x', v: 4 }, // not asked for: dropped
    ];
    const groups = groupBy(
      ['a', 'b', 'c'],
      rows,
      (row) => row.owner,
      strip('owner'),
    );
    expect([...groups]).toEqual([
      ['a', [{ v: 2 }]],
      ['b', [{ v: 1 }, { v: 3 }]],
      ['c', []],
    ]);
  });

  it('pageOf uses the extra row only to tell that another page follows', () => {
    expect(pageOf([1, 2, 3], 2)).toEqual({ items: [1, 2], hasNextPage: true });
    expect(pageOf([1, 2], 2)).toEqual({ items: [1, 2], hasNextPage: false });
  });

  it('yearsOverlap compares each start with the other end, either end open', () => {
    expect(yearsOverlap(paintings, undefined, undefined)).toBeUndefined();
    expect(sqlOf(yearsOverlap(paintings, 1800, 1900)!)).toMatchObject({
      sql: '("paintings"."year_to" >= $1 and "paintings"."year_from" <= $2)',
      params: [1800, 1900],
    });
    expect(sqlOf(yearsOverlap(paintings, undefined, 1900)!).params).toEqual([
      1900,
    ]);
  });
});
