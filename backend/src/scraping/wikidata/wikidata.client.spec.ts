import type { SourceHttp } from '../source-http.js';
import {
  freeLicense,
  itemIds,
  stringValue,
  texts,
  WikidataClient,
  yearValue,
  type WikidataEntity,
} from './wikidata.client.js';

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
});
