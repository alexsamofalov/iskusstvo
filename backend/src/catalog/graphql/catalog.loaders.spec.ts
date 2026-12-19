import type { CatalogRepository } from '../catalog.repository.js';
import type { BooksRepository } from '../books.repository.js';
import type { LiteratureRepository } from '../literature.repository.js';
import type { MusicRepository } from '../music.repository.js';
import { CatalogLoaders } from './catalog.loaders.js';

function setup() {
  const repo = {
    termsBy: vi.fn(
      async (_kind: string, ids: readonly string[]) =>
        new Map(
          ids.map((id) => [id, [{ slug: `s-${id}`, names: { en: id } }]]),
        ),
    ),
    imagesById: vi.fn(async () => new Map()),
    paintingsByArtist: vi.fn(async () => new Map()),
  };
  return {
    repo,
    loaders: new CatalogLoaders(
      repo as unknown as CatalogRepository,
      {} as MusicRepository,
      {} as LiteratureRepository,
      {} as BooksRepository,
    ),
  };
}

describe('CatalogLoaders', () => {
  it('batches the loads of one tick into one repository call', async () => {
    const { repo, loaders } = setup();
    const set = loaders.for({}, 'en');
    const [a, b] = await Promise.all([
      set.artistStyles.load('a'),
      set.artistStyles.load('b'),
    ]);
    expect(repo.termsBy).toHaveBeenCalledTimes(1);
    expect(repo.termsBy).toHaveBeenCalledWith('artistStyles', ['a', 'b']);
    expect(a).toEqual([{ slug: 's-a', names: { en: 'a' } }]);
    expect(b[0].slug).toBe('s-b');
  });

  it('fills keys the repository did not return', async () => {
    const { loaders } = setup();
    const set = loaders.for({}, 'en');
    expect(await set.images.load('missing')).toBeNull();
    expect(await set.artistPaintings.load('nobody')).toEqual([]);
  });

  it('keeps one set per request and per locale', async () => {
    const { repo, loaders } = setup();
    const request1 = {};
    expect(loaders.for(request1, 'en')).toBe(loaders.for(request1, 'en'));
    expect(loaders.for(request1, 'ru')).not.toBe(loaders.for(request1, 'en'));
    expect(loaders.for({}, 'en')).not.toBe(loaders.for(request1, 'en'));

    await loaders.for(request1, 'ru').artistPaintings.load('x');
    expect(repo.paintingsByArtist).toHaveBeenCalledWith(['x'], 'ru');
  });
});
