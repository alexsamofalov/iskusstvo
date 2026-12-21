import {
  withMul,
  type ItemLabel,
  type WikidataEntity,
} from '../wikidata/wikidata.client.js';
import {
  referencedItems,
  toPainterDetails,
  withCountry,
} from './painter-details.js';

const item = (id: string) => ({
  mainsnak: { datavalue: { value: { id } } },
  rank: 'normal' as const,
});
const year = (y: string, precision = 11) => ({
  mainsnak: {
    datavalue: { value: { time: `${y}-03-30T00:00:00Z`, precision } },
  },
  rank: 'normal' as const,
});
const str = (value: string) => ({
  mainsnak: { datavalue: { value } },
  rank: 'normal' as const,
});

const vanGogh: WikidataEntity = {
  id: 'Q5582',
  labels: {
    en: { value: 'Vincent van Gogh' },
    ru: { value: 'Винсент Ван Гог' },
  },
  claims: {
    P569: [year('+1853')],
    P570: [year('+1890')],
    P27: [item('Q29999'), item('Q31')],
    P106: [
      item('Q1028181'),
      { ...item('Q1'), rank: 'deprecated' },
      item('Q42'),
    ],
    P135: [item('Q166713')],
    P136: [item('Q191163')],
    P18: [str('Self-portrait - Vincent van Gogh.jpg')],
    P1066: [item('Q591907')],
    P737: [item('Q296'), item('Q591907')],
    P245: [str('500115588')],
    P650: [str('32439')],
  },
  sitelinks: {
    enwiki: {
      title: 'Vincent van Gogh',
      url: 'https://en.wikipedia.org/wiki/Vincent_van_Gogh',
    },
    commonswiki: {
      title: 'Category:Vincent van Gogh',
      url: 'https://commons.wikimedia.org/x',
    },
  },
};

const labels = new Map<string, ItemLabel>([
  ['Q29999', { names: { en: 'Kingdom of the Netherlands' }, iso: 'NL' }],
  ['Q1028181', { names: { en: 'painter', ru: 'художник' } }],
  ['Q166713', { names: { en: 'Post-Impressionism' } }],
  ['Q191163', { names: { en: 'landscape art' } }],
  // No English label: left out.
  ['Q42', { names: { ru: 'что-то' } }],
  // A dissolved state without an ISO code: left out of the countries.
  ['Q31', { names: { en: 'Dutch Republic' } }],
]);

describe('toPainterDetails', () => {
  it('maps names, years, terms, sources and relations', () => {
    const d = toPainterDetails(vanGogh, labels, new Map());
    expect(d).toMatchObject({
      qid: 'Q5582',
      names: { en: 'Vincent van Gogh', ru: 'Винсент Ван Гог' },
      birthYear: 1853,
      deathYear: 1890,
      countries: [
        {
          wikidataId: 'Q29999',
          isoCode: 'NL',
          names: { en: 'Kingdom of the Netherlands' },
        },
      ],
      professions: [
        { wikidataId: 'Q1028181', names: { en: 'painter', ru: 'художник' } },
      ],
      movements: [{ wikidataId: 'Q166713' }],
      genres: [{ wikidataId: 'Q191163' }],
      teachers: ['Q591907'],
      influencedBy: ['Q296', 'Q591907'],
      sitelinks: 2,
    });
    expect(d.portrait).toBeUndefined();
    expect(d.sources).toEqual([
      {
        source: 'wikidata',
        externalId: 'Q5582',
        url: 'https://www.wikidata.org/wiki/Q5582',
      },
      {
        source: 'wikipedia',
        externalId: 'en:Vincent van Gogh',
        url: 'https://en.wikipedia.org/wiki/Vincent_van_Gogh',
      },
      {
        source: 'ulan',
        externalId: '500115588',
        url: 'http://vocab.getty.edu/page/ulan/500115588',
      },
      {
        source: 'rkd',
        externalId: '32439',
        url: 'https://rkd.nl/explore/artists/32439',
      },
    ]);
  });

  it('keeps a composer’s MusicBrainz and IMSLP ids as sources', () => {
    const composer = {
      ...vanGogh,
      id: 'Q7315',
      claims: {
        P434: [str('9ddd7abc-9e1b-471d-8031-583bc6bc8be9')],
        P839: [str('Category:Tchaikovsky, Pyotr')],
      },
      sitelinks: {},
    };
    expect(
      toPainterDetails(composer, new Map(), new Map()).sources.slice(1),
    ).toEqual([
      {
        source: 'musicbrainz',
        externalId: '9ddd7abc-9e1b-471d-8031-583bc6bc8be9',
        url: 'https://musicbrainz.org/artist/9ddd7abc-9e1b-471d-8031-583bc6bc8be9',
      },
      {
        source: 'imslp',
        externalId: 'Category:Tchaikovsky, Pyotr',
        url: 'https://imslp.org/wiki/Category:Tchaikovsky,_Pyotr',
      },
    ]);
  });

  it('keeps the portrait only when it is public domain or CC0', () => {
    const file = {
      title: 'File:Self-portrait - Vincent van Gogh.jpg',
      url: 'https://upload.wikimedia.org/vg.jpg',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:vg.jpg',
      artist: 'Vincent van Gogh',
    };
    const name = 'Self-portrait - Vincent van Gogh.jpg';
    expect(
      toPainterDetails(
        vanGogh,
        labels,
        new Map([[name, { ...file, license: 'pd' }]]),
      ).portrait,
    ).toEqual({
      url: file.url,
      license: 'pd',
      credit: 'Vincent van Gogh',
      pageUrl: file.pageUrl,
    });
    expect(
      toPainterDetails(
        vanGogh,
        labels,
        new Map([[name, { ...file, license: 'cc-by-sa-4.0' }]]),
      ).portrait,
    ).toBeUndefined();
  });

  it('ignores a year less precise than a year', () => {
    const d = toPainterDetails(
      { id: 'Q1', claims: { P569: [year('+1500', 8)] } },
      labels,
      new Map(),
    );
    expect(d.birthYear).toBeUndefined();
  });

  it('lists the items whose labels are needed, deprecated claims left out', () => {
    expect(referencedItems(vanGogh)).toEqual([
      'Q29999',
      'Q31',
      'Q1028181',
      'Q42',
      'Q166713',
      'Q191163',
    ]);
  });
});

describe('withMul', () => {
  it('uses the "mul" label as English when English has none', () => {
    expect(withMul({ mul: 'Albrecht Dürer', ru: 'Альбрехт Дюрер' })).toEqual({
      en: 'Albrecht Dürer',
      ru: 'Альбрехт Дюрер',
    });
    expect(withMul({ mul: 'X', en: 'Y' })).toEqual({ en: 'Y' });
  });
});

describe('withCountry', () => {
  const d = toPainterDetails(vanGogh, labels, new Map());

  it('puts the chosen present-day country first, named in every locale', () => {
    expect(withCountry(d, 'BE', ['en', 'ru']).countries).toEqual([
      { isoCode: 'BE', names: { en: 'Belgium', ru: 'Бельгия' } },
      {
        wikidataId: 'Q29999',
        isoCode: 'NL',
        names: { en: 'Kingdom of the Netherlands' },
      },
    ]);
  });

  it('does not repeat a country the citizenships have', () => {
    expect(withCountry(d, 'NL', ['en']).countries).toEqual([
      { isoCode: 'NL', names: { en: 'Netherlands' } },
    ]);
  });

  it('leaves the countries alone without a code, for SU and for unknown codes', () => {
    expect(withCountry(d, undefined, ['en'])).toBe(d);
    expect(withCountry(d, 'SU', ['en'])).toBe(d);
    expect(withCountry(d, 'ZZ', ['en'])).toBe(d);
  });
});
