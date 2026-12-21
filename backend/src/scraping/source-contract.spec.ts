import {
  expectContract,
  fixtureHttp,
  vanGogh,
  type Route,
} from '../../test/helpers/source-contract.js';
import type { CatalogLocales } from './catalog-locales.js';
import type { PaintingSource } from './painting-source.js';
import type { SourcePage } from './scraped.js';
import type { SourceHttp } from './source-http.js';
import { ArticSource } from './sources/artic.source.js';
import { ClevelandSource } from './sources/cleveland.source.js';
import { MetSource } from './sources/met.source.js';
import type { NgaIndex } from './sources/nga-index.js';
import { NgaSource } from './sources/nga.source.js';
import { RijksmuseumSource } from './sources/rijksmuseum.source.js';
import { WikidataSource } from './sources/wikidata.source.js';
import { WikidataClient } from './wikidata/wikidata.client.js';

const locales = {
  list: async () => ['de', 'en', 'fr', 'it', 'ja', 'nl', 'ru'],
} as CatalogLocales;

/**
 * Every source against its recorded responses: the shared contract on every page, then the
 * source's own expectations. A new source adds one case.
 */
interface SourceCase {
  name: string;
  make: (http: SourceHttp) => PaintingSource;
  routes: Route[];
  /** How many pages to follow (each through `next`). */
  pages: number;
  check: (pages: SourcePage[]) => void;
}

/** A tiny source over a made-up API: exercises the harness itself. */
class FakeSource implements PaintingSource {
  readonly id = 'fake';
  readonly authoritative = false;
  constructor(private readonly http: SourceHttp) {}
  async paintingsBy(_painter: unknown, cursor = '0'): Promise<SourcePage> {
    const res = await this.http.json<{
      items: { id: string; title: string; license: string }[];
      next?: string;
    }>(`https://fake.example.org/paintings?page=${cursor}`);
    return {
      items: res.items.map((i) => ({
        record: { source: 'fake', externalId: i.id },
        titles: { en: i.title },
        ...(i.license === 'cc0'
          ? {
              image: {
                url: `https://fake.example.org/${i.id}.jpg`,
                license: 'cc0' as const,
              },
            }
          : {}),
      })),
      next: res.next,
    };
  }
}

/** The built NGA index, kept in memory instead of Redis. */
const ngaStore = () => {
  let saved: NgaIndex | undefined;
  return {
    load: async () => saved,
    save: async (index: NgaIndex) => {
      saved = index;
    },
  };
};

const CASES: SourceCase[] = [
  {
    name: 'nga',
    make: (http) => new NgaSource(http, ngaStore()),
    routes: [[/opendata\/main\/data\/(\w+)\.csv$/, '$1.csv']],
    pages: 1,
    check: ([first]) => {
      expect(first!.next).toBeUndefined();
      // His 10 paintings: not the prints, nor the two "Imitator of Vincent van Gogh".
      expect(first!.items).toHaveLength(10);
      expect(first!.items.map((i) => i.record.externalId)).not.toContain(
        '46628',
      );
      expect(
        first!.items.find((i) => i.record.externalId === '46626'),
      ).toMatchObject({
        record: {
          source: 'nga',
          url: 'https://www.nga.gov/collection/art-object-page.46626.html',
        },
        wikidataId: 'Q948894',
        titles: { en: 'La Mousmé' },
        media: { en: 'Oil on canvas' },
        years: { from: 1888, to: 1888 },
        heightCm: 73.3,
        widthCm: 60.3,
        inventoryNumber: '1963.10.151',
        museum: { wikidataId: 'Q214867' },
        styles: [{ names: { en: 'Post-Impressionist' } }],
        keywords: [{ names: { en: 'girl' }, weight: 6 }],
        image: {
          url: expect.stringMatching(
            /^https:\/\/api\.nga\.gov\/iiif\/.+\/full\/!3000,3000\/0\/default\.jpg$/,
          ),
          license: 'cc0',
        },
      });
    },
  },
  {
    name: 'rijksmuseum',
    make: (http) => new RijksmuseumSource(http),
    routes: [
      [
        /search\/collection\?creator=Vincent\+van\+Gogh&type=painting&imageAvailable=true$/,
        'search.json',
      ],
      [/id\.rijksmuseum\.nl\/(\d+)$/, 'object-$1.json'],
    ],
    pages: 1,
    check: ([first]) => {
      expect(first!.next).toBeUndefined();
      expect(first!.items).toHaveLength(5);
      expect(first!.items[0]).toMatchObject({
        record: {
          source: 'rijksmuseum',
          externalId: '200109305',
          url: 'https://www.rijksmuseum.nl/en/collection/SK-A-3307',
        },
        titles: {
          en: 'Farming Village at Twilight',
          nl: 'Boerendorp in de avond',
        },
        descriptions: { nl: expect.stringMatching(/^Gezicht op een dorp/) },
        media: { en: 'oil on canvas', nl: 'olieverf op doek' },
        years: { from: 1884, to: 1884 },
        heightCm: 57,
        widthCm: 82,
        inventoryNumber: 'SK-A-3307',
        museum: { wikidataId: 'Q190804' },
        image: {
          url: 'https://iiif.micr.io/egrgo/full/!3000,3000/0/default.jpg',
          license: 'pd',
        },
      });
      // A catalogue number is not a description.
      expect(first!.items[3]!.descriptions).toBeUndefined();
    },
  },
  {
    name: 'cleveland',
    make: (http) => new ClevelandSource(http),
    routes: [
      [
        /api\/artworks\/\?artists=Vincent\+van\+Gogh&has_image=1&limit=20&skip=0$/,
        'artworks-0.json',
      ],
    ],
    pages: 1,
    check: ([first]) => {
      expect(first!.next).toBeUndefined();
      // Paintings only: the print and the drawing are left out.
      expect(first!.items.map((i) => i.record.externalId)).toEqual([
        '1958.31',
        '1947.209',
        '1958.32',
      ]);
      expect(first!.items[0]).toMatchObject({
        record: {
          source: 'cleveland',
          externalId: '1958.31',
          url: 'https://clevelandart.org/art/1958.31',
        },
        titles: { en: 'Adeline Ravoux' },
        descriptions: {
          en: expect.stringMatching(
            /^In May 1890, Vincent van Gogh arrived in Auvers/,
          ),
        },
        media: { en: 'Oil on fabric' },
        years: { from: 1890, to: 1890 },
        heightCm: 50.2,
        widthCm: 50.5,
        inventoryNumber: '1958.31',
        museum: { wikidataId: 'Q657415' },
        image: {
          url: 'https://openaccess-cdn.clevelandart.org/1958.31/1958.31_print.jpg',
          license: 'cc0',
        },
      });
    },
  },
  {
    name: 'artic',
    make: (http) => new ArticSource(http),
    routes: [
      [/agents\/search\?q=Vincent\+van\+Gogh/, 'agents.json'],
      [
        /artworks\/search\?query%5Bbool%5D%5Bmust%5D%5B%5D%5Bterm%5D%5Bartist_id%5D=40610&.*page=1$/,
        'artworks-1.json',
      ],
    ],
    pages: 2,
    check: ([first]) => {
      // One page of 18: the artist found by ULAN id (not "Imitator of Vincent van Gogh").
      expect(first!.next).toBeUndefined();
      const bedroom = first!.items.find((i) => i.record.externalId === '28560');
      expect(bedroom).toMatchObject({
        titles: { en: 'The Bedroom' },
        media: { en: 'Oil on canvas' },
        years: { from: 1889, to: 1889 },
        heightCm: 73.6,
        widthCm: 92.3,
        inventoryNumber: '1926.417',
        museum: { wikidataId: 'Q239303' },
        styles: [{ names: { en: 'Post-Impressionism' } }],
        image: {
          url: expect.stringMatching(
            /^https:\/\/www\.artic\.edu\/iiif\/2\/.+\/full\/!3000,3000\/0\/default\.jpg$/,
          ),
          license: 'cc0',
        },
      });
      const subjects = bedroom!.keywords!.map((k) => k.names.en);
      // "blue (color)" reads "blue"; exhibition history is not a subject.
      expect(subjects).toContain('blue');
      expect(subjects).not.toContain("Chicago World's Fairs");
      expect(subjects).not.toContain('painting');
    },
  },
  {
    name: 'met',
    make: (http) => new MetSource(http),
    routes: [
      [
        /v1\.1\/search\?artistOrCulture=true&hasImages=true&q=Vincent\+van\+Gogh$/,
        'search.json',
      ],
      [/v1\/objects\/(\d+)$/, 'object-$1.json'],
    ],
    pages: 2,
    check: ([first, second]) => {
      // 37 found by name; 20 looked at a page.
      expect(first!.next).toBe('20');
      expect(second!.next).toBeUndefined();
      const items = [...first!.items, ...second!.items];
      // His paintings only: his prints, and works by others that mention him, are left out.
      expect(items).toHaveLength(18);
      expect(items.find((i) => i.record.externalId === '436524')).toEqual({
        record: {
          source: 'met',
          externalId: '436524',
          url: 'https://www.metmuseum.org/art/collection/search/436524',
        },
        wikidataId: 'Q9213165',
        titles: { en: 'Sunflowers' },
        media: { en: 'Oil on canvas' },
        years: { from: 1887, to: 1887 },
        heightCm: 43.2,
        widthCm: 61,
        museum: expect.objectContaining({ wikidataId: 'Q160236' }),
        inventoryNumber: '49.41',
        keywords: [
          { wikidataId: 'Q171497', names: { en: 'sunflowers' }, weight: 5 },
          { wikidataId: 'Q170571', names: { en: 'still life' }, weight: 5 },
        ],
        image: expect.objectContaining({ license: 'cc0' }),
      });
      // The recorded search finds his etchings too (classification "Prints"): none is kept.
      expect(items.map((i) => i.media?.en)).not.toContain('Etching');
    },
  },
  {
    name: 'wikidata',
    make: (http) => new WikidataSource(new WikidataClient(http), locales),
    routes: [
      [/sparql .*OFFSET\+0\b/, 'paintings-0.json'],
      [/sparql .*OFFSET\+25\b/, 'paintings-25.json'],
      // The museums' countries: asked for after the labels of everything else.
      [/sparql (?!.*Q166713).*rdfs%3Alabel/, 'labels-countries.json'],
      [/sparql .*rdfs%3Alabel/, 'labels.json'],
      [/wbgetentities/, 'entities.json'],
      [/commons\.wikimedia\.org/, 'commons.json'],
    ],
    pages: 2,
    check: ([first, second]) => {
      // 26 found: a page of 25 and more to come; the recording keeps three of them.
      expect(first!.next).toBe('25');
      expect(second).toEqual({ items: [] });
      const byId = new Map(first!.items.map((i) => [i.wikidataId, i]));
      expect(byId.get('Q45585')).toMatchObject({
        titles: { en: 'The Starry Night', ru: 'Звёздная ночь', ja: '星月夜' },
        media: { en: 'oil paint on canvas', ru: 'масляные краски, холст' },
        years: { from: 1889, to: 1889 },
        widthCm: 92.1,
        heightCm: 73.7,
        inventoryNumber: '472.1941',
        museum: {
          wikidataId: 'Q188740',
          names: { en: 'Museum of Modern Art' },
          country: { wikidataId: 'Q30', isoCode: 'US' },
        },
        styles: [{ wikidataId: 'Q166713' }],
        image: { license: 'pd' },
      });
      const keywords = byId.get('Q45585')!.keywords!;
      expect(keywords[0]).toMatchObject({
        names: { en: 'landscape painting' },
        weight: 8,
      });
      expect(
        keywords.some((k) => k.names.en === 'star' && k.weight === 5),
      ).toBe(true);
      // Wikidata knows the NGA's id: the museum's record will merge into this painting.
      expect(byId.get('Q948894')!.sameAs).toEqual([
        { source: 'nga', externalId: '46626' },
      ]);
      // Its only Commons file is a photographer's own, CC BY-SA: no image.
      expect(byId.get('Q500554')!.image).toBeUndefined();
      expect(byId.get('Q500554')!.museum?.names.en).toBe(
        'Kröller-Müller Museum',
      );
    },
  },
  {
    name: 'fake',
    make: (http) => new FakeSource(http),
    routes: [
      [/page=0$/, 'page-0.json'],
      [/page=1$/, 'page-1.json'],
    ],
    pages: 2,
    check: ([first, second]) => {
      expect(first!.items.map((i) => i.titles.en)).toEqual([
        'Sunflowers',
        'Irises',
      ]);
      expect(first!.items[1]!.image).toBeUndefined();
      expect(second!.next).toBeUndefined();
    },
  },
];

describe.each(CASES)('$name source (recorded responses)', (c) => {
  it('meets the contract on every page and maps its records', async () => {
    const http = fixtureHttp(c.name, c.routes);
    const source = c.make(http);
    const pages: SourcePage[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < c.pages; i++) {
      const page = await source.paintingsBy(vanGogh, cursor);
      expectContract(source, page);
      pages.push(page);
      cursor = page.next;
      if (!cursor) break;
    }
    c.check(pages);
  });
});
