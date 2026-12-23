import type { SourceHttp } from '../source-http.js';
import {
  freeImage,
  freeLicense,
  itemIds,
  stringValue,
  texts,
  WikidataClient,
  yearValue,
  type WikidataEntity,
} from './wikidata.client.js';

const uri = (q: string) => ({
  type: 'uri',
  value: `http://www.wikidata.org/entity/${q}`,
});
const lit = (value: string) => ({ type: 'literal', value });

function setup(...responses: unknown[]) {
  const json = vi.fn();
  for (const r of responses) json.mockResolvedValueOnce(r);
  return {
    client: new WikidataClient({ json } as unknown as SourceHttp),
    json,
  };
}

describe('WikidataClient', () => {
  it('posts SPARQL and shortens item IRIs to Q-ids', async () => {
    const { client, json } = setup({
      results: {
        bindings: [
          {
            a: { type: 'uri', value: 'http://www.wikidata.org/entity/Q5582' },
            links: { type: 'literal', value: '268' },
            page: { type: 'uri', value: 'https://example.org/x' },
          },
        ],
      },
    });
    await expect(client.sparql('SELECT')).resolves.toEqual([
      { a: 'Q5582', links: '268', page: 'https://example.org/x' },
    ]);
    expect(json).toHaveBeenCalledWith(
      'https://query.wikidata.org/sparql',
      expect.objectContaining({ form: { query: 'SELECT' }, intervalMs: 1000 }),
    );
  });

  it('finds items by a museum id, the first item for each id', async () => {
    const item = (q: string) => ({
      type: 'uri',
      value: `http://www.wikidata.org/entity/${q}`,
    });
    const { client, json } = setup({
      results: {
        bindings: [
          { id: lit('28560'), item: item('Q1') },
          { id: lit('28560'), item: item('Q2') },
          { id: lit('80607'), item: item('Q3') },
        ],
      },
    });
    const found = await client.itemsByExternalId('P4610', [
      '28560',
      '80607',
      '28560',
      '1',
    ]);
    expect([...found]).toEqual([
      ['28560', 'Q1'],
      ['80607', 'Q3'],
    ]);
    expect(json.mock.calls[0]![1].form.query).toContain(
      'VALUES ?id { "28560" "80607" "1" }',
    );
    expect(json.mock.calls[0]![1].form.query).toContain('wdt:P4610');
    await expect(client.itemsByExternalId('P4610', [])).resolves.toEqual(
      new Map(),
    );
    await expect(client.itemsByExternalId('x }', ['1'])).resolves.toEqual(
      new Map(),
    );
    expect(json).toHaveBeenCalledTimes(1);
  });

  it('finds items by inventory number in a collection, not ambiguous ones', async () => {
    const item = (q: string) => ({
      type: 'uri',
      value: `http://www.wikidata.org/entity/${q}`,
    });
    const { client, json } = setup({
      results: {
        bindings: [
          { inv: lit('1958.31'), item: item('Q1') },
          { inv: lit('1958.32'), item: item('Q2') },
          { inv: lit('1958.32'), item: item('Q3') },
          { inv: lit('1958.30'), item: item('Q4') },
          { inv: lit('1958.30'), item: item('Q4') },
        ],
      },
    });
    const found = await client.itemsByInventoryNumber('Q657415', [
      '1958.31',
      '1958.32',
      '1958.30',
    ]);
    expect([...found]).toEqual([
      ['1958.31', 'Q1'],
      ['1958.30', 'Q4'],
    ]);
    expect(json.mock.calls[0]![1].form.query).toContain('wdt:P195 wd:Q657415');
    await expect(client.itemsByInventoryNumber('Q657415', [])).resolves.toEqual(
      new Map(),
    );
    await expect(client.itemsByInventoryNumber('x', ['1'])).resolves.toEqual(
      new Map(),
    );
  });

  it('reads entities in batches of 50 and leaves missing ones out', async () => {
    const ids = Array.from({ length: 51 }, (_, i) => `Q${i + 1}`);
    const { client, json } = setup(
      { entities: { Q1: { id: 'Q1' }, Q2: { id: 'Q2', missing: '' } } },
      {},
    );
    const found = await client.entities(ids, 'labels', ['en', 'ru']);
    expect([...found.keys()]).toEqual(['Q1']);
    expect(json).toHaveBeenCalledTimes(2);
    const first = new URL(json.mock.calls[0]![0] as string);
    expect(first.searchParams.get('ids')?.split('|')).toHaveLength(50);
    expect(first.searchParams.get('languages')).toBe('en|ru');
  });

  it('reads Commons files with license and plain-text credit, by asked and normalized name', async () => {
    const { client, json } = setup({
      query: {
        normalized: [{ from: 'File:A_b.jpg', to: 'File:A b.jpg' }],
        pages: {
          '1': {
            title: 'File:A b.jpg',
            imageinfo: [
              {
                url: 'https://upload.wikimedia.org/a.jpg?x=1',
                descriptionurl:
                  'https://commons.wikimedia.org/wiki/File:A_b.jpg',
                extmetadata: {
                  License: { value: 'PD-old' },
                  Artist: { value: '<a href="x">Vincent &amp; Theo</a>' },
                  Credit: { value: '' },
                },
              },
            ],
          },
          '-1': { title: 'File:Gone.jpg', missing: '' },
          '2': { title: 'File:NoInfo.jpg' },
        },
      },
    });
    const files = await client.commonsFiles([
      'A_b.jpg',
      'File:Gone.jpg',
      'NoInfo.jpg',
      'A_b.jpg',
    ]);
    const file = files.get('A_b.jpg');
    expect(file).toEqual({
      title: 'File:A_b.jpg',
      url: 'https://upload.wikimedia.org/a.jpg',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:A_b.jpg',
      license: 'pd-old',
      artist: 'Vincent & Theo',
      credit: undefined,
    });
    expect(files.get('A b.jpg')).toBe(file);
    expect(files.has('Gone.jpg')).toBe(false);
    expect(
      new URL(json.mock.calls[0]![0] as string).searchParams.get('titles'),
    ).toBe('File:A_b.jpg|File:Gone.jpg|File:NoInfo.jpg');
  });

  it('reads labels with ISO codes and countries, "mul" as English, cached', async () => {
    const { client, json } = setup({
      results: {
        bindings: [
          { x: uri('Q183'), label: lit('Germany'), lang: lit('en') },
          { x: uri('Q183'), iso: lit('DE') },
          { x: uri('Q190804'), label: lit('Rijksmuseum'), lang: lit('mul') },
          { x: uri('Q190804'), country: uri('Q55') },
          // A country is in itself: not its own country.
          { x: uri('Q183'), country: uri('Q183') },
        ],
      },
    });
    const labels = await client.labels(['Q183', 'Q190804', 'Q9'], ['en', 'ru']);
    expect(labels.get('Q183')).toEqual({ names: { en: 'Germany' }, iso: 'DE' });
    expect(labels.get('Q190804')).toEqual({
      names: { en: 'Rijksmuseum' },
      country: 'Q55',
    });
    expect(labels.get('Q9')).toEqual({ names: {} });
    await client.labels(['Q183'], ['en', 'ru']);
    expect(json).toHaveBeenCalledTimes(1);
    expect(
      (json.mock.calls[0]![1] as { form: { query: string } }).form.query,
    ).toContain('"en", "ru", "mul"');
  });

  it('takes no "unknown value" country, and asks only about items', async () => {
    const genid = 'http://www.wikidata.org/.well-known/genid/91e84179';
    const { client, json } = setup({
      results: {
        bindings: [
          { x: uri('Q132158401'), country: { type: 'uri', value: genid } },
        ],
      },
    });
    const labels = await client.labels(['Q132158401', genid], ['en']);
    expect(labels.get('Q132158401')).toEqual({ names: {} });
    expect(labels.has(genid)).toBe(false);
    const query = (json.mock.calls[0]![1] as { form: { query: string } }).form
      .query;
    expect(query).toContain('wd:Q132158401');
    expect(query).not.toContain('genid');
  });

  it('downloads a big Commons file, or a scanned book, as a thumbnail', async () => {
    const { client, json } = setup({
      query: {
        pages: {
          '1': {
            title: 'File:Big.jpg',
            imageinfo: [
              {
                url: 'https://upload.wikimedia.org/big.jpg',
                width: 9000,
                thumburl:
                  'https://thumb.wikimedia.org/3840px-big.jpg?utm_source=x',
                thumbwidth: 3840,
                descriptionurl: 'd',
                extmetadata: { License: { value: 'cc0' } },
              },
            ],
          },
          '3': {
            title: 'File:Treasure Seekers.djvu',
            imageinfo: [
              {
                url: 'https://upload.wikimedia.org/seekers.djvu',
                width: 1500,
                thumburl:
                  'https://upload.wikimedia.org/thumb/seekers.djvu/page1-1500px-seekers.djvu.jpg',
                thumbwidth: 1500,
                descriptionurl: 'd',
              },
            ],
          },
          '2': {
            title: 'File:Small.jpg',
            imageinfo: [
              {
                url: 'https://upload.wikimedia.org/small.jpg',
                width: 2000,
                thumburl: 'https://thumb.wikimedia.org/2000px-small.jpg',
                thumbwidth: 2000,
                descriptionurl: 'd',
              },
            ],
          },
        },
      },
    });
    const files = await client.commonsFiles([
      'Big.jpg',
      'Small.jpg',
      'Treasure Seekers.djvu',
    ]);
    expect(files.get('Treasure Seekers.djvu')?.url).toBe(
      'https://upload.wikimedia.org/thumb/seekers.djvu/page1-1500px-seekers.djvu.jpg',
    );
    expect(files.get('Big.jpg')?.url).toBe(
      'https://thumb.wikimedia.org/3840px-big.jpg',
    );
    expect(files.get('Small.jpg')?.url).toBe(
      'https://upload.wikimedia.org/small.jpg',
    );
    expect(
      new URL(json.mock.calls[0]![0] as string).searchParams.get('iiurlwidth'),
    ).toBe('3840');
  });

  it('copes with an empty Commons answer', async () => {
    const { client } = setup({});
    await expect(client.commonsFiles(['x.jpg'])).resolves.toEqual(new Map());
  });
});

describe('claim helpers', () => {
  const entity: WikidataEntity = {
    id: 'Q1',
    claims: {
      P1: [
        { rank: 'normal', mainsnak: { datavalue: { value: { id: 'Q2' } } } },
        { rank: 'preferred', mainsnak: { datavalue: { value: { id: 'Q3' } } } },
        {
          rank: 'deprecated',
          mainsnak: { datavalue: { value: { id: 'Q4' } } },
        },
        { rank: 'normal', mainsnak: {} },
        { rank: 'normal', mainsnak: { datavalue: { value: 'text' } } },
      ],
      P2: [
        { rank: 'normal', mainsnak: { datavalue: { value: '' } } },
        { rank: 'normal', mainsnak: { datavalue: { value: 'abc' } } },
      ],
      P3: [
        {
          rank: 'normal',
          mainsnak: {
            datavalue: {
              value: { time: '-0450-00-00T00:00:00Z', precision: 9 },
            },
          },
        },
      ],
      P4: [
        {
          rank: 'normal',
          mainsnak: {
            datavalue: { value: { time: 'garbage', precision: 11 } },
          },
        },
      ],
    },
  };

  it('lists item ids, preferred first, deprecated left out', () => {
    expect(itemIds(entity, 'P1')).toEqual(['Q3', 'Q2']);
    expect(itemIds(entity, 'P9')).toEqual([]);
  });

  it('reads the first non-empty string', () => {
    expect(stringValue(entity, 'P2')).toBe('abc');
    expect(stringValue(entity, 'P1')).toBe('text');
    expect(stringValue(entity, 'P9')).toBeUndefined();
  });

  it('reads signed years', () => {
    expect(yearValue(entity, 'P3')).toBe(-450);
    expect(yearValue(entity, 'P4')).toBeUndefined();
    expect(yearValue(entity, 'P9')).toBeUndefined();
  });

  it('keeps non-empty texts, trimmed', () => {
    expect(texts({ en: { value: ' A ' }, ru: { value: ' ' } })).toEqual({
      en: 'A',
    });
    expect(texts(undefined)).toEqual({});
  });

  it('accepts only public domain and CC0 licenses', () => {
    expect(freeLicense('cc0')).toBe('cc0');
    expect(freeLicense('cc-zero')).toBe('cc0');
    expect(freeLicense('pd')).toBe('pd');
    expect(freeLicense('pd-art')).toBe('pd');
    expect(freeLicense('public domain')).toBe('pd');
    expect(freeLicense('cc-by-sa-4.0')).toBeUndefined();
    expect(freeLicense(undefined)).toBeUndefined();
  });

  it('makes a free Commons file an image to import, crediting its author', () => {
    const file = {
      title: 'File:Title page.jpg',
      url: 'https://upload.wikimedia.org/a.jpg',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Title_page.jpg',
      credit: 'Scan',
      artist: 'Unknown printer',
    };
    expect(freeImage({ ...file, license: 'pd' })).toEqual({
      url: file.url,
      license: 'pd',
      credit: 'Unknown printer',
      pageUrl: file.pageUrl,
    });
    expect(freeImage({ ...file, license: 'cc-by-4.0' })).toBeUndefined();
    expect(freeImage(undefined)).toBeUndefined();
  });
});
