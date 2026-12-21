import { configService } from '../../../test/helpers/env.js';
import type { PainterRef } from '../scraped.js';
import type { SourceHttp } from '../source-http.js';
import {
  type NgaIndex,
  type NgaObject,
  RedisNgaIndexStore,
} from './nga-index.js';
import { NgaSource, toPainting } from './nga.source.js';

const painter = {
  wikidataId: 'Q1',
  names: { en: 'A' },
} as unknown as PainterRef;
const object = (id: number): NgaObject => ({
  id,
  accession: `1.${id}`,
  title: `Work ${id}`,
  date: '',
  begin: null,
  end: null,
  medium: '',
  dimensions: '',
  credit: '',
  themes: [],
  keywords: [],
  styles: [],
});
const index = (builtAt: string, count = 30): NgaIndex => {
  const ids = Array.from({ length: count }, (_, i) => i + 1);
  return {
    builtAt,
    byArtist: { Q1: ids },
    objects: Object.fromEntries(ids.map((id) => [id, object(id)])),
  };
};
/** No CSV rows at all: building gives an empty index. */
const emptyHttp = {
  chunks: async function* () {
    yield '';
  },
} as unknown as SourceHttp;

describe('NgaSource', () => {
  it('pages through a fresh stored index, read once', async () => {
    const store = {
      load: vi.fn().mockResolvedValue(index(new Date().toISOString())),
      save: vi.fn(),
    };
    const source = new NgaSource(emptyHttp, store);
    const first = await source.paintingsBy(painter);
    expect(first.items).toHaveLength(25);
    expect(first.next).toBe('25');
    const second = await source.paintingsBy(painter, first.next);
    expect(second.items.map((i) => i.record.externalId)).toEqual([
      '26',
      '27',
      '28',
      '29',
      '30',
    ]);
    expect(second.next).toBeUndefined();
    expect(store.load).toHaveBeenCalledTimes(1);
    await expect(
      source.paintingsBy({ ...painter, wikidataId: 'Q2' }),
    ).resolves.toEqual({ items: [] });
    await expect(
      source.paintingsBy({ ...painter, wikidataId: null }),
    ).resolves.toEqual({ items: [] });
  });

  it('builds and stores the index when the stored one is stale', async () => {
    const store = {
      load: vi.fn().mockResolvedValue(index('2000-01-01T00:00:00Z')),
      save: vi.fn(),
    };
    const source = new NgaSource(emptyHttp, store);
    await expect(source.paintingsBy(painter)).resolves.toEqual({ items: [] });
    expect(store.save).toHaveBeenCalledWith(
      expect.objectContaining({ byArtist: {}, objects: {} }),
    );
  });

  it('tries again on the next call after a failed build', async () => {
    const store = {
      load: vi
        .fn()
        .mockRejectedValueOnce(new Error('redis down'))
        .mockResolvedValue(index(new Date().toISOString())),
      save: vi.fn(),
    };
    const source = new NgaSource(emptyHttp, store);
    await expect(source.paintingsBy(painter)).rejects.toThrow('redis down');
    await expect(source.paintingsBy(painter)).resolves.toMatchObject({
      next: '25',
    });
  });

  it('maps what an object lacks to nothing', () => {
    expect(
      toPainting({
        ...object(5),
        title: ' ',
        dimensions: 'overall: 10 × 20 cm\nframed: 30 × 40 cm',
      }),
    ).toEqual({
      record: {
        source: 'nga',
        externalId: '5',
        url: 'https://www.nga.gov/collection/art-object-page.5.html',
      },
      titles: { en: 'National Gallery of Art 1.5' },
      heightCm: 10,
      widthCm: 20,
      museum: expect.objectContaining({ wikidataId: 'Q214867' }),
      inventoryNumber: '1.5',
      styles: [],
      keywords: [],
    });
  });
});

describe('RedisNgaIndexStore', () => {
  it('keeps the index gzipped, for 30 days', async () => {
    const store = new RedisNgaIndexStore(configService({}));
    let saved: Buffer | undefined;
    const redis = {
      status: 'ready',
      set: vi.fn(async (_key: string, data: Buffer) => {
        saved = data;
      }),
      getBuffer: vi.fn(async () => saved ?? null),
      quit: vi.fn(),
    };
    Object.assign(store, { redis });
    await expect(store.load()).resolves.toBeUndefined();
    const built = index('2026-01-01T00:00:00Z', 2);
    await store.save(built);
    expect(redis.set).toHaveBeenCalledWith(
      'scraping:nga-index:v1',
      expect.any(Buffer),
      'EX',
      30 * 24 * 60 * 60,
    );
    expect(saved![0]).toBe(0x1f); // gzip magic
    await expect(store.load()).resolves.toEqual(built);
    await store.onApplicationShutdown();
    expect(redis.quit).toHaveBeenCalled();
  });
});
