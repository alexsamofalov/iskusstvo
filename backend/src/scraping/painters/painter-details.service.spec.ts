import type { Database } from '../../db/db.module.js';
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
    sparql: vi.fn().mockResolvedValue([
      { x: 'Q183', label: 'Germany', lang: 'en', iso: 'DE' },
      { x: 'Q2', label: 'Renaissance', lang: 'mul' },
    ]),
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
  const db = {
    select: () => ({ from: async () => [{ code: 'en' }, { code: 'ru' }] }),
  } as unknown as Database;
  return {
    service: new PainterDetailsService(
      wikidata as unknown as WikidataClient,
      db,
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
    // Labels are cached between batches.
    await service.fetch(['Q5580']);
    expect(wikidata.sparql).toHaveBeenCalledTimes(1);
  });

  it('lists teachers and influences as pairs', async () => {
    const { service } = setup();
    await expect(service.relations(['Q5580'])).resolves.toEqual([
      { artist: 'Q5580', related: 'Q9', kind: 'teacher' },
      { artist: 'Q5580', related: 'Q8', kind: 'influence' },
    ]);
  });
});
