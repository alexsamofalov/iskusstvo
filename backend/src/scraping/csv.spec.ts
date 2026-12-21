import { csvRecords, csvRows } from './csv.js';

async function* from(...chunks: string[]) {
  yield* chunks;
}

async function all<T>(rows: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const row of rows) out.push(row);
  return out;
}

describe('csv', () => {
  it('reads quoted commas, quotes and line breaks', async () => {
    const text = 'a,b,c\r\n1,"x, y","say ""hi"""\n2,"two\nlines",\n';
    await expect(all(csvRows(from(text)))).resolves.toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['2', 'two\nlines', ''],
    ]);
  });

  it('gives the same rows however the text is split into chunks', async () => {
    const text = 'a,b\n"q""",z\n"x\ny",w';
    const whole = await all(csvRows(from(text)));
    for (let i = 1; i < text.length; i++)
      await expect(
        all(csvRows(from(text.slice(0, i), text.slice(i)))),
      ).resolves.toEqual(whole);
    expect(whole).toEqual([
      ['a', 'b'],
      ['q"', 'z'],
      ['x\ny', 'w'],
    ]);
  });

  it('keys rows by the header, without a byte order mark', async () => {
    await expect(
      all(csvRecords(from('﻿id,name\n1,Ann\n2\n'))),
    ).resolves.toEqual([
      { id: '1', name: 'Ann' },
      { id: '2', name: '' },
    ]);
  });
});
