import type { PainterRef } from '../scraped.js';
import type { SourceHttp } from '../source-http.js';
import { ArticSource } from './artic.source.js';

const painter = {
  names: { en: 'Edouard Manet' },
  birthYear: 1832,
  sourceIds: {},
  wikidataId: 'Q40599',
} as unknown as PainterRef;

describe('ArticSource', () => {
  it('finds the artist by name and birth year without a ULAN id, then pages', async () => {
    const json = vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            id: 1,
            title: 'Follower of Édouard Manet',
            birth_date: null,
            ulan_id: null,
          },
          { id: 2, title: 'Édouard Manet', birth_date: 1832, ulan_id: null },
        ],
      })
      .mockResolvedValueOnce({ pagination: { total_pages: 3 }, data: [] });
    const source = new ArticSource({ json } as unknown as SourceHttp);
    await expect(source.paintingsBy(painter)).resolves.toEqual({
      items: [],
      next: '2:2',
    });
    expect(json.mock.calls[1]![0]).toContain('%5Bartist_id%5D=2&');
  });

  it('continues from the cursor without looking the artist up again', async () => {
    const json = vi
      .fn()
      .mockResolvedValue({ pagination: { total_pages: 3 }, data: [] });
    const source = new ArticSource({ json } as unknown as SourceHttp);
    await expect(source.paintingsBy(painter, '2:3')).resolves.toEqual({
      items: [],
    });
    expect(json).toHaveBeenCalledTimes(1);
    expect(json.mock.calls[0]![0]).toContain('page=3');
  });

  it('has nothing when the artist is not there or has no English name', async () => {
    const json = vi.fn().mockResolvedValue({ data: [] });
    const source = new ArticSource({ json } as unknown as SourceHttp);
    await expect(source.paintingsBy(painter)).resolves.toEqual({ items: [] });
    await expect(
      source.paintingsBy({ ...painter, names: {} }),
    ).resolves.toEqual({ items: [] });
  });
});
