import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IMAGE_LICENSES } from '../../src/db/schema/index.js';
import type { PaintingSource } from '../../src/scraping/painting-source.js';
import type {
  RecordingPage,
  RecordingSource,
} from '../../src/scraping/recordings/recording-source.js';
import type {
  PainterRef,
  ScrapedPainting,
  SourcePage,
} from '../../src/scraping/scraped.js';
import type {
  FetchOptions,
  SourceHttp,
} from '../../src/scraping/source-http.js';

const FIXTURES = join(import.meta.dirname, '../fixtures/scraping');

/**
 * A recorded response: the first route whose pattern matches the URL (and form body) wins.
 * The file name may use the pattern's groups: [/objects\/(\d+)/, 'object-$1.json'].
 */
export type Route = [pattern: RegExp, file: string];

/**
 * SourceHttp over recorded responses in test/fixtures/scraping/<source>/: no network. An
 * unrouted URL fails the test, so a source can't silently call something unrecorded.
 */
export function fixtureHttp(
  source: string,
  routes: Route[],
): SourceHttp & {
  calls: string[];
} {
  const calls: string[] = [];
  const read = (url: string, options: FetchOptions = {}) => {
    const key = options.form
      ? `${url} ${new URLSearchParams(options.form)}`
      : url;
    calls.push(key);
    for (const [pattern, file] of routes) {
      const match = pattern.exec(key);
      if (match)
        return readFileSync(
          join(
            FIXTURES,
            source,
            file.replace(/\$(\d)/g, (_, i: string) => match[Number(i)] ?? ''),
          ),
          'utf8',
        );
    }
    throw new Error(`No fixture for ${key}`);
  };
  return {
    calls,
    text: async (url: string, options?: FetchOptions) => read(url, options),
    // In two halves, so a parser must handle a record split between chunks.
    chunks: async function* (url: string, options?: FetchOptions) {
      const text = read(url, options);
      const half = Math.floor(text.length / 2);
      yield text.slice(0, half);
      yield text.slice(half);
    },
    json: async (url: string, options?: FetchOptions) =>
      JSON.parse(read(url, options)) as unknown,
  } as unknown as SourceHttp & { calls: string[] };
}

export const vanGogh: PainterRef = {
  artistId: '0193f000-0000-7000-8000-0000000000aa',
  slug: 'vincent-van-gogh',
  wikidataId: 'Q5582',
  names: { en: 'Vincent van Gogh', ru: 'Винсент Ван Гог' },
  birthYear: 1853,
  deathYear: 1890,
  sourceIds: { ulan: '500115588' },
};

const QID = /^Q[1-9][0-9]*$/;

/** What every source must give, whatever it is: checked on every recorded page. */
export function expectContract(source: PaintingSource, page: SourcePage): void {
  expect(page.next === undefined || typeof page.next === 'string').toBe(true);
  const ids = page.items.map((i) => i.record.externalId);
  expect(new Set(ids).size).toBe(ids.length);
  for (const item of page.items) expectPainting(source, item);
}

function expectPainting(source: PaintingSource, item: ScrapedPainting): void {
  const where = `${source.id} ${item.record.externalId}`;
  expect(item.record.source, where).toBe(source.id);
  expect(item.record.externalId, where).not.toBe('');
  expect(
    Object.values(item.titles).some((t) => t && t.trim()),
    `${where}: a title`,
  ).toBe(true);
  if (item.wikidataId) expect(item.wikidataId, where).toMatch(QID);
  if (item.image)
    expect(IMAGE_LICENSES as readonly string[], `${where}: license`).toContain(
      item.image.license,
    );
  if (item.years)
    expect(item.years.from, where).toBeLessThanOrEqual(item.years.to);
  for (const n of [item.widthCm, item.heightCm])
    if (n !== undefined) expect(n, where).toBeGreaterThan(0);
  const terms = [
    ...(item.styles ?? []),
    ...(item.keywords ?? []),
    ...(item.museum ? [item.museum] : []),
  ];
  for (const term of terms) {
    expect(term.names.en, `${where}: English name`).toBeTruthy();
    if (term.wikidataId) expect(term.wikidataId, where).toMatch(QID);
  }
  for (const k of item.keywords ?? []) {
    expect(k.weight, where).toBeGreaterThanOrEqual(1);
    expect(k.weight, where).toBeLessThanOrEqual(10);
  }
  for (const r of item.sameAs ?? []) expect(r.externalId, where).not.toBe('');
}

export const tchaikovsky: PainterRef = {
  artistId: '0193f000-0000-7000-8000-0000000000bb',
  slug: 'pyotr-ilyich-tchaikovsky',
  wikidataId: 'Q7315',
  names: { en: 'Pyotr Ilyich Tchaikovsky', ru: 'Пётр Ильич Чайковский' },
  birthYear: 1840,
  deathYear: 1893,
  sourceIds: {},
};

/** What every recording source must give: free mp3s with a title, ids unique on a page. */
export function expectRecordingContract(
  source: RecordingSource,
  page: RecordingPage,
): void {
  expect(page.next === undefined || typeof page.next === 'string').toBe(true);
  const ids = page.items.map((i) => i.record.externalId);
  expect(new Set(ids).size).toBe(ids.length);
  for (const item of page.items) {
    const where = `${source.id} ${item.record.externalId}`;
    expect(item.record.source, where).toBe(source.id);
    expect(item.record.externalId, where).not.toBe('');
    expect(
      Object.values(item.titles).some((t) => t && t.trim()),
      `${where}: a title`,
    ).toBe(true);
    expect(item.audio.url, where).toMatch(/^https:\/\//);
    expect(IMAGE_LICENSES as readonly string[], `${where}: license`).toContain(
      item.audio.license,
    );
    if (item.album) {
      expect(item.album.record.externalId, where).not.toBe('');
      expect(item.albumPosition, where).toBeGreaterThan(0);
      if (item.album.cover)
        expect(IMAGE_LICENSES as readonly string[], where).toContain(
          item.album.cover.license,
        );
    }
  }
}
