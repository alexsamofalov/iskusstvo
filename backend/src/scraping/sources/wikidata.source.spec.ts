import type { CatalogLocales } from '../catalog-locales.js';
import type { PainterRef } from '../scraped.js';
import type {
  Claim,
  ItemLabel,
  WikidataClient,
  WikidataEntity,
} from '../wikidata/wikidata.client.js';
import {
  lengthCm,
  media,
  toScrapedPainting,
  WikidataSource,
  years,
} from './wikidata.source.js';

type Snak = Claim['mainsnak'];
const time = (t: string, precision = 11): Snak => ({
  datavalue: { value: { time: `${t}-00-00T00:00:00Z`, precision } },
});
const item = (id: string): Snak => ({ datavalue: { value: { id } } });
const claim = (mainsnak: Snak, qualifiers?: Claim['qualifiers']): Claim => ({
  rank: 'normal',
  mainsnak,
  ...(qualifiers ? { qualifiers } : {}),
});
const entity = (claims: Record<string, Claim[]>): WikidataEntity => ({
  id: 'Q1',
  claims,
});

describe('years', () => {
  it('reads a year, circa when sourced so', () => {
    expect(years(entity({ P571: [claim(time('+1889', 9))] }))).toEqual({
      from: 1889,
      to: 1889,
    });
    expect(
      years(
        entity({
          P571: [claim(time('+1665', 9), { P1480: [item('Q5727902')] })],
        }),
      ),
    ).toEqual({ from: 1665, to: 1665, circa: true });
  });

  it('spans a decade or a century, circa', () => {
    expect(years(entity({ P571: [claim(time('+1650', 8))] }))).toEqual({
      from: 1650,
      to: 1659,
      circa: true,
    });
    // Wikidata writes the 17th century as +1700.
    expect(years(entity({ P571: [claim(time('+1700', 7))] }))).toEqual({
      from: 1601,
      to: 1700,
      circa: true,
    });
  });

  it('prefers the earliest and latest dates', () => {
    expect(
      years(
        entity({
          P571: [
            claim(time('+1500', 7), {
              P1319: [time('+1490', 9)],
              P1326: [time('+1495', 9)],
            }),
          ],
        }),
      ),
    ).toEqual({ from: 1490, to: 1495 });
  });

  it('gives nothing for no date or a vaguer one', () => {
    expect(years(entity({}))).toBeUndefined();
    expect(years(entity({ P571: [claim(time('+2000', 6))] }))).toBeUndefined();
    expect(years(entity({ P571: [claim({})] }))).toBeUndefined();
  });
});

describe('lengthCm', () => {
  const amount = (a: string, unit: string): Snak => ({
    datavalue: {
      value: { amount: a, unit: `http://www.wikidata.org/entity/${unit}` },
    },
  });

  it('converts metres, millimetres and inches to centimetres', () => {
    expect(
      lengthCm(entity({ P2048: [claim(amount('+1.5', 'Q11573'))] }), 'P2048'),
    ).toBe(150);
    expect(
      lengthCm(entity({ P2048: [claim(amount('+455', 'Q174789'))] }), 'P2048'),
    ).toBe(45.5);
    expect(
      lengthCm(entity({ P2048: [claim(amount('+10', 'Q218593'))] }), 'P2048'),
    ).toBe(25.4);
  });

  it('skips unknown units and nonsense', () => {
    expect(
      lengthCm(entity({ P2048: [claim(amount('+3', 'Q1'))] }), 'P2048'),
    ).toBeUndefined();
    expect(
      lengthCm(entity({ P2048: [claim(amount('0', 'Q174728'))] }), 'P2048'),
    ).toBeUndefined();
    expect(lengthCm(entity({}), 'P2048')).toBeUndefined();
  });
});

describe('media', () => {
  const labels = new Map<string, ItemLabel>([
    ['Q296955', { names: { en: 'oil paint', ru: 'масляные краски' } }],
    ['Q12321255', { names: { en: 'canvas' } }],
    ['Q287', { names: { en: 'wood', ru: 'дерево' } }],
  ]);
  const surface = { P518: [item('Q861259')] };

  it('reads "paint on support" in English, lists them elsewhere, skips half-named', () => {
    expect(
      media(
        entity({
          P186: [claim(item('Q296955')), claim(item('Q12321255'), surface)],
        }),
        labels,
      ),
    ).toEqual({ en: 'oil paint on canvas' });
    expect(
      media(
        entity({
          P186: [claim(item('Q296955')), claim(item('Q287'), surface)],
        }),
        labels,
      ),
    ).toEqual({ en: 'oil paint on wood', ru: 'масляные краски, дерево' });
    expect(media(entity({ P186: [claim(item('Q296955'))] }), labels)).toEqual({
      en: 'oil paint',
      ru: 'масляные краски',
    });
    expect(media(entity({}), labels)).toEqual({});
    // Nothing marked as the surface: the supports are found by name.
    expect(
      media(
        entity({
          P186: [
            claim(item('Q296955')),
            claim(item('Q287')),
            claim(item('Q12321255')),
          ],
        }),
        labels,
      ),
    ).toEqual({ en: 'oil paint on wood and canvas' });
  });
});

describe('toScrapedPainting', () => {
  it('credits other creators, falls back to the title, skips private collections', () => {
    const p = toScrapedPainting(
      {
        id: 'Q9',
        claims: {
          P170: [claim(item('Q5582')), claim(item('Q296'))],
          P1476: [
            claim({
              datavalue: {
                value: { text: 'Zonnebloemen', language: 'nl' } as never,
              },
            }),
          ],
          P195: [
            claim(item('Q768717')),
            claim(item('Q190804'), { P582: [time('+1900')] }),
          ],
          P3634: [claim({ datavalue: { value: '436524' } })],
        },
      },
      'Q5582',
      new Map([['Q190804', { names: { en: 'Rijksmuseum' } }]]),
      new Map(),
    );
    expect(p).toMatchObject({
      titles: { nl: 'Zonnebloemen' },
      artists: [{ wikidataId: 'Q296' }],
      sameAs: [{ source: 'met', externalId: '436524' }],
    });
    expect(p.museum).toBeUndefined();
  });
});

describe('WikidataSource', () => {
  it('has nothing for a painter without a Wikidata id, or without paintings', async () => {
    const sparql = vi.fn().mockResolvedValue([]);
    const source = new WikidataSource(
      { sparql } as unknown as WikidataClient,
      { list: async () => ['en'] } as CatalogLocales,
    );
    const painter = { wikidataId: null } as PainterRef;
    await expect(source.paintingsBy(painter)).resolves.toEqual({ items: [] });
    expect(sparql).not.toHaveBeenCalled();
    await expect(
      source.paintingsBy({ ...painter, wikidataId: 'Q5582' }, '50'),
    ).resolves.toEqual({
      items: [],
    });
    expect(sparql.mock.calls[0]![0]).toContain('OFFSET 50');
  });
});
