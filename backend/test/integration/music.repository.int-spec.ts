import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { MusicRepository } from '../../src/catalog/music/music.repository.js';
import { CoreModule } from '../../src/core.module.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';
import { MediaRepository } from '../../src/catalog/media/media.repository.js';
import { LookupsRepository } from '../../src/catalog/lookups/lookups.repository.js';
import { ArtistsRepository } from '../../src/catalog/artists/artists.repository.js';

describe('MusicRepository (Postgres)', () => {
  let app: INestApplicationContext;
  let music: MusicRepository;
  let catalog: Awaited<ReturnType<typeof seedCatalog>>;
  let data: Awaited<ReturnType<typeof seedMusic>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, CatalogModule],
    }).compile();
    app = await moduleRef.init();
    music = app.get(MusicRepository);
    await resetState(app);
    catalog = await seedCatalog(getDb(app));
    data = await seedMusic(getDb(app), catalog);
  });

  afterAll(async () => {
    await app?.close();
  });

  const NO_ALBUM = '00000000-0000-7000-8000-000000000000';
  const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

  it('localizes titles and texts: requested locale, else English, else the slug', async () => {
    const ru = await music.findTrackBySlug('waltz-in-f', 'ru');
    expect(ru).toMatchObject({
      title: 'Вальс фа мажор',
      description: 'Единственное сохранившееся сочинение Толстого.',
      lyrics: null,
      yearFrom: 1849,
      yearTo: 1849,
    });
    expect((await music.findTrackBySlug('waltz-in-f', 'de'))?.title).toBe(
      'Waltz in F major',
    );
    expect(await music.findTrackBySlug('volga-boatmen', 'ru')).toMatchObject({
      title: 'Эй, ухнем',
      lyrics: expect.stringMatching(/^Эй, ухнем/),
    });
    expect((await music.findTrackBySlug('wave-sound', 'ru'))?.title).toBe(
      'wave-sound',
    );
    expect(await music.findTrackBySlug('nope', 'en')).toBeUndefined();
  });

  it('lists newest first and pages by id', async () => {
    const page1 = await music.listTracks({ first: 2, locale: 'en' });
    expect(slugs(page1.items)).toEqual(['wave-sound', 'volga-boatmen']);
    expect(page1.hasNextPage).toBe(true);
    const page2 = await music.listTracks({
      first: 2,
      after: page1.items[1].id,
      locale: 'en',
    });
    expect(slugs(page2.items)).toEqual(['waltz-in-f']);
    expect(page2.hasNextPage).toBe(false);
  });

  it.each([
    [{ artist: 'leo-tolstoy' }, ['wave-sound', 'waltz-in-f']],
    [{ artist: 'katsushika-hokusai' }, ['wave-sound']],
    [{ genre: 'classical' }, ['waltz-in-f']],
    [{ genre: 'folk' }, ['volga-boatmen']],
    [{ style: 'ukiyo-e' }, ['wave-sound']],
    [{ keyword: 'waves' }, ['waltz-in-f']],
    [{ language: 'ru' }, ['volga-boatmen']],
    [{ yearFrom: 1840 }, ['waltz-in-f']],
    [{ yearTo: 1831 }, ['wave-sound']],
    [{ yearFrom: 1800, yearTo: 1900 }, ['wave-sound', 'waltz-in-f']],
    [{ artist: 'leo-tolstoy', genre: 'classical' }, ['waltz-in-f']],
    [{ genre: 'jazz' }, []],
  ])('filters by %o', async (filter, expected) => {
    const page = await music.listTracks({ first: 10, filter, locale: 'en' });
    expect(slugs(page.items)).toEqual(expected);
  });

  it('tracksByArtist: earliest first, localized, [] for none', async () => {
    const { tolstoy, vermeer } = catalog.artists;
    const byArtist = await music.tracksByArtist([tolstoy.id, vermeer.id], 'ru');
    expect(byArtist.get(tolstoy.id)?.map((t) => t.title)).toEqual([
      'wave-sound',
      'Вальс фа мажор',
    ]);
    expect(byArtist.get(tolstoy.id)?.[0]).not.toHaveProperty('artistId');
    expect(byArtist.get(vermeer.id)).toEqual([]);
  });

  it('artistsByWork musicTrack: in credit order', async () => {
    const { waveTrack, song } = data.tracks;
    const byTrack = await app
      .get(ArtistsRepository)
      .artistsByWork('musicTrack', [waveTrack.id, song.id], 'ru');
    expect(byTrack.get(waveTrack.id)?.map((a) => a.slug)).toEqual([
      'katsushika-hokusai',
      'leo-tolstoy',
    ]);
    expect(byTrack.get(song.id)).toEqual([]);
  });

  it('keywordsBy musicTrack: heaviest first, with the weight', async () => {
    const { waltz, song } = data.tracks;
    const byTrack = await app
      .get(LookupsRepository)
      .keywordsBy('musicTrack', [waltz.id, song.id]);
    expect(byTrack.get(waltz.id)).toEqual([
      { slug: 'waves', names: { en: 'Waves', ru: 'Волны' }, weight: 3 },
      { slug: 'sea', names: { en: 'Sea' }, weight: 1 },
    ]);
    expect(byTrack.get(song.id)).toEqual([]);
  });

  it('languagesByTrack, genres through termsBy, audiosById, listMusicGenres', async () => {
    const { waltz, song, waveTrack } = data.tracks;
    const langs = await music.languagesByTrack([song.id, waltz.id]);
    expect(langs.get(song.id)).toEqual([
      { code: 'ru', names: { en: 'Russian', ru: 'Русский' } },
    ]);
    expect(langs.get(waltz.id)).toEqual([]); // instrumental

    const genres = await app
      .get(LookupsRepository)
      .termsBy('musicTrackGenres', [waltz.id]);
    expect(genres.get(waltz.id)).toEqual([
      {
        slug: 'classical',
        names: { en: 'Classical', ru: 'Классическая музыка' },
      },
    ]);

    const audios = await app
      .get(MediaRepository)
      .audiosById([waveTrack.audioId!]);
    expect(audios.get(waveTrack.audioId!)).toMatchObject({
      status: 'ready',
      durationMs: 61_000,
    });

    expect(slugs(await music.listMusicGenres())).toEqual(['classical', 'folk']);
  });

  it('filters tracks by mood', async () => {
    const page = await music.listTracks({
      first: 10,
      filter: { mood: 'calm' },
      locale: 'en',
    });
    expect(page.items.map((t) => t.id)).toEqual([data.tracks.waltz.id]);
  });

  it('albums: localized, listed newest first, tracks in album order', async () => {
    expect(
      await music.findAlbumBySlug('at-yasnaya-polyana', 'ru'),
    ).toMatchObject({
      title: 'At Yasnaya Polyana',
      yearFrom: 1849,
      imageId: catalog.images.pearlImage.id,
    });
    expect(await music.findAlbumBySlug('nope', 'en')).toBeUndefined();
    const page = await music.listAlbums({ first: 5, locale: 'en' });
    expect(slugs(page.items)).toEqual(['at-yasnaya-polyana']);
    expect(page.hasNextPage).toBe(false);

    const byAlbum = await music.tracksByAlbum([data.album.id, NO_ALBUM], 'en');
    expect(slugs(byAlbum.get(data.album.id)!)).toEqual([
      'volga-boatmen',
      'waltz-in-f',
    ]);
    expect(byAlbum.get(NO_ALBUM)).toEqual([]);
    const byId = await music.albumsById([data.album.id], 'en');
    expect(byId.get(data.album.id)?.slug).toBe('at-yasnaya-polyana');
  });

  it('filters tracks by album', async () => {
    const page = await music.listTracks({
      first: 10,
      filter: { album: 'at-yasnaya-polyana' },
      locale: 'en',
    });
    expect(slugs(page.items)).toEqual(['volga-boatmen', 'waltz-in-f']);
    expect(
      (
        await music.listTracks({
          first: 10,
          filter: { album: 'nope' },
          locale: 'en',
        })
      ).items,
    ).toEqual([]);
  });
});
