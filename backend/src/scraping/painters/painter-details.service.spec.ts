import type { CatalogLocales } from '../catalog-locales.js';
import type {
  WikidataClient,
  WikidataEntity,
} from '../wikidata/wikidata.client.js';
import { PainterDetailsService } from './painter-details.service.js';

const item = (id: string) => ({
  rank: 'normal' as const,
  mainsnak: { datavalue: { value: { id } } },
});

const durer: WikidataEntity = {
  id: 'Q5580',
  labels: { mul: { value: 'Albrecht Dürer' }, ru: { value: 'Альбрехт Дюрер' } },
  claims: {
    P27: [item('Q183')],
    P135: [item('Q2')],
    P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Durer.jpg' } } }],
    P1066: [item('Q9')],
    P737: [item('Q8')],
  },
};

function setup() {
  const wikidata = {
    entities: vi.fn().mockResolvedValue(new Map([['Q5580', durer]])),
    labels: vi.fn().mockResolvedValue(
      new Map([
        ['Q183', { names: { en: 'Germany' }, iso: 'DE' }],
        ['Q2', { names: { en: 'Renaissance' } }],
      ]),
    ),
    commonsFiles: vi
      .fn()
      .mockResolvedValue(
        new Map([
          [
            'Durer.jpg',
            { title: 'File:Durer.jpg', url: 'u', pageUrl: 'p', license: 'pd' },
          ],
        ]),
      ),
  };
  const locales = { list: vi.fn().mockResolvedValue(['en', 'ru']) };
  return {
    service: new PainterDetailsService(
      wikidata as unknown as WikidataClient,
      locales as unknown as CatalogLocales,
    ),
    wikidata,
  };
}

describe('PainterDetailsService', () => {
  it('fetches entities, the labels of what they point to, and portraits', async () => {
    const { service, wikidata } = setup();
    const [d] = await service.fetch(['Q5580']);
    expect(wikidata.entities).toHaveBeenCalledWith(
      ['Q5580'],
      'labels|descriptions|claims|sitelinks/urls',
      ['en', 'ru', 'mul'],
    );
    expect(d).toMatchObject({
      names: { en: 'Albrecht Dürer', ru: 'Альбрехт Дюрер' },
      countries: [
        { wikidataId: 'Q183', isoCode: 'DE', names: { en: 'Germany' } },
      ],
      movements: [{ wikidataId: 'Q2', names: { en: 'Renaissance' } }],
      portrait: { url: 'u', license: 'pd' },
    });
    expect(wikidata.labels).toHaveBeenCalledWith(['Q183', 'Q2'], ['en', 'ru']);
    await expect(service.catalogLocales()).resolves.toEqual(['en', 'ru']);
  });

  it('lists teachers and influences as pairs', async () => {
    const { service } = setup();
    await expect(service.relations(['Q5580'])).resolves.toEqual([
      { artist: 'Q5580', related: 'Q9', kind: 'teacher' },
      { artist: 'Q5580', related: 'Q8', kind: 'influence' },
    ]);
  });
});
