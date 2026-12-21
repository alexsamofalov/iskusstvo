import type { PainterRef } from '../scraped.js';
import type { SourceHttp } from '../source-http.js';
import { RijksmuseumSource, toPainting } from './rijksmuseum.source.js';

const painter = {
  names: { en: 'Rembrandt' },
  wikidataId: 'Q5598',
  birthYear: 1606,
  sourceIds: { ulan: '500011051' },
} as unknown as PainterRef;
const SEARCH = 'https://data.rijksmuseum.nl/search/collection?creator=x';
const maker = (ulan: string) => ({
  produced_by: {
    part: [
      {
        carried_out_by: [
          { equivalent: [{ id: `http://vocab.getty.edu/ulan/${ulan}` }] },
        ],
      },
    ],
  },
});

describe('RijksmuseumSource', () => {
  it('reads 20 objects at a time, then follows the next search page', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => ({
      id: `https://id.rijksmuseum.nl/${i}`,
    }));
    const json = vi.fn(async (url: string) =>
      url.startsWith(SEARCH)
        ? { orderedItems: ids, next: { id: `${SEARCH}&pageToken=b` } }
        : {
            id: url,
            ...maker(Number(url.split('/').pop()) % 2 ? '500011051' : '1'),
          },
    );
    const source = new RijksmuseumSource({ json } as unknown as SourceHttp);
    const first = await source.paintingsBy(painter, `${SEARCH}#0`);
    expect(first.items).toHaveLength(10);
    expect(first.next).toBe(`${SEARCH}#20`);
    const second = await source.paintingsBy(painter, first.next);
    expect(second.items).toHaveLength(5);
    expect(second.next).toBe(`${SEARCH}&pageToken=b#0`);
  });

  it('refuses a cursor for another host, and a painter without an English name', async () => {
    const json = vi.fn();
    const source = new RijksmuseumSource({ json } as unknown as SourceHttp);
    await expect(
      source.paintingsBy(painter, 'https://evil.example/?#0'),
    ).resolves.toEqual({ items: [] });
    await expect(
      source.paintingsBy({ ...painter, names: {} }),
    ).resolves.toEqual({ items: [] });
    expect(json).not.toHaveBeenCalled();
  });

  it('matches by Wikidata id without a ULAN id', async () => {
    const object = {
      id: 'https://id.rijksmuseum.nl/7',
      produced_by: {
        part: [
          {
            carried_out_by: [
              { equivalent: [{ id: 'http://www.wikidata.org/entity/Q5598' }] },
            ],
          },
        ],
      },
    };
    const json = vi.fn(async (url: string) =>
      url.startsWith(SEARCH) ? { orderedItems: [{ id: object.id }] } : object,
    );
    const source = new RijksmuseumSource({ json } as unknown as SourceHttp);
    const page = await source.paintingsBy(
      { ...painter, sourceIds: {} },
      `${SEARCH}#0`,
    );
    expect(page).toEqual({
      items: [expect.objectContaining({ titles: { en: 'Rijksmuseum 7' } })],
    });
  });

  it('maps a bare object to what it has', () => {
    expect(toPainting({ id: 'https://id.rijksmuseum.nl/9' })).toEqual({
      record: {
        source: 'rijksmuseum',
        externalId: '9',
        url: 'https://id.rijksmuseum.nl/9',
      },
      titles: { en: 'Rijksmuseum 9' },
      museum: expect.objectContaining({ wikidataId: 'Q190804' }),
    });
    const circa = toPainting({
      id: 'https://id.rijksmuseum.nl/9',
      produced_by: {
        timespan: {
          begin_of_the_begin: '1640-01-01T00:00:00Z',
          end_of_the_end: '1645-12-31T23:59:59Z',
          identified_by: [{ content: 'c. 1640 - c. 1645' }],
        },
      },
    });
    expect(circa.years).toEqual({ from: 1640, to: 1645, circa: true });
  });
});
