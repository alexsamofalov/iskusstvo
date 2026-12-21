import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PainterRef } from '../scraped.js';
import { SourceHttpError, type SourceHttp } from '../source-http.js';
import { MetSource } from './met.source.js';

const FIXTURES = join(
  import.meta.dirname,
  '../../../test/fixtures/scraping/met',
);
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'));

const vanGogh: PainterRef = {
  artistId: 'a',
  slug: 'vincent-van-gogh',
  wikidataId: 'Q5582',
  names: { en: 'Vincent van Gogh' },
  birthYear: 1853,
  deathYear: 1890,
  sourceIds: {},
};

describe('MetSource', () => {
  it('skips an object the Met has removed (404), keeping the rest of the page', async () => {
    const json = vi.fn(async (url: string) => {
      if (url.includes('/search?'))
        return { total: 2, objectIDs: [999999, 436524] };
      if (url.endsWith('/999999'))
        throw new SourceHttpError(`HTTP 404 from ${url}`, 404, false);
      return fixture(`object-${url.split('/').pop()}.json`);
    });
    const met = new MetSource({ json } as unknown as SourceHttp);

    const page = await met.paintingsBy(vanGogh);
    expect(page.items.map((i) => i.record.externalId)).toEqual(['436524']);
  });

  it('still fails the page on any other error', async () => {
    const json = vi.fn(async (url: string) => {
      if (url.includes('/search?')) return { total: 1, objectIDs: [436524] };
      throw new SourceHttpError(`HTTP 500 from ${url}`, 500, true);
    });
    const met = new MetSource({ json } as unknown as SourceHttp);
    await expect(met.paintingsBy(vanGogh)).rejects.toMatchObject({
      status: 500,
    });
  });
});
