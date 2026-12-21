import type { PainterRef } from '../scraped.js';
import type { SourceHttp } from '../source-http.js';
import { ClevelandSource, toPainting } from './cleveland.source.js';

const painter = {
  names: { en: 'Claude Monet' },
  birthYear: 1840,
  sourceIds: {},
} as unknown as PainterRef;

describe('ClevelandSource', () => {
  it('pages by 20 and keeps only the painter’s paintings and prints', async () => {
    const work = (n: number, creator: string, type = 'Painting') => ({
      id: n,
      accession_number: `1.${n}`,
      type,
      creators: [{ description: creator, role: 'artist' }],
    });
    const json = vi.fn().mockResolvedValue({
      info: { total: 45 },
      data: [
        work(1, 'Claude Monet (French, 1840–1926)'),
        work(2, 'Claude Monet (French, 1840–1926)', 'Drawing'),
        work(3, 'Jean Monet (French, 1867–1914)'),
        work(4, 'Claude Monet (French, 1900–1960)'),
      ],
    });
    const source = new ClevelandSource({ json } as unknown as SourceHttp);
    const page = await source.paintingsBy(painter, '20');
    expect(page.next).toBe('40');
    expect(page.items.map((i) => i.record.externalId)).toEqual(['1.1']);
    expect(json.mock.calls[0]![0]).toContain('skip=20');
    await expect(
      source.paintingsBy({ ...painter, names: {} }),
    ).resolves.toEqual({ items: [] });
  });

  it('reads sizes from the text, and gives no image unless CC0', () => {
    const p = toPainting({
      id: 9,
      accession_number: '2000.9',
      title: ' ',
      measurements: 'Framed: 90 x 100 cm; Unframed: 61 x 73.5 cm (24 x 28 in.)',
      technique: 'oil on canvas',
      description: '<p>A <em>view</em> &amp; more&nbsp;</p>',
      share_license_status: 'Copyrighted',
      images: { web: { url: 'https://x/web.jpg' } },
    });
    expect(p).toMatchObject({
      titles: { en: 'Cleveland Museum of Art 2000.9' },
      heightCm: 61,
      widthCm: 73.5,
      media: { en: 'Oil on canvas' },
      descriptions: { en: 'A view & more' },
      record: { url: 'https://clevelandart.org/art/2000.9' },
    });
    expect(p.image).toBeUndefined();
    expect(
      toPainting({ id: 1, accession_number: '1', description: '<br>' })
        .descriptions,
    ).toBeUndefined();
  });
});
