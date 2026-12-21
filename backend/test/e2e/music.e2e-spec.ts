import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';
import { LookupsRepository } from '../../src/catalog/lookups/lookups.repository.js';

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

describe('Music GraphQL API (real Postgres)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    await resetState(app);
    const catalog = await seedCatalog(getDb(app));
    await seedMusic(getDb(app), catalog);
  });

  afterAll(async () => {
    await app?.close();
  });

  function gql<T>(query: string, variables: Record<string, unknown> = {}) {
    return request(app.getHttpServer())
      .post('/graphql')
      .send({ query, variables })
      .then((res) => res.body as GqlResponse<T>);
  }

  it('returns a track with everything linked, in Russian with English fallbacks', async () => {
    const res = await gql<{ musicTrack: Record<string, unknown> }>(
      `query ($slug: String!) {
        musicTrack(slug: $slug, locale: "ru") {
          slug title description lyrics year { from to circa }
          genres { slug name } styles { slug name } languages { code }
          keywords { slug name weight } artists { slug name }
          audio { id } cover { id }
        }
      }`,
      { slug: 'waltz-in-f' },
    );
    expect(res.errors).toBeUndefined();
    expect(res.data!.musicTrack).toEqual({
      slug: 'waltz-in-f',
      title: 'Вальс фа мажор',
      description: 'Единственное сохранившееся сочинение Толстого.',
      lyrics: null,
      year: { from: 1849, to: 1849, circa: false },
      genres: [{ slug: 'classical', name: 'Классическая музыка' }],
      styles: [],
      languages: [], // instrumental
      keywords: [
        { slug: 'waves', name: 'Волны', weight: 3 },
        { slug: 'sea', name: 'Sea', weight: 1 }, // no ru name: English
      ],
      artists: [{ slug: 'leo-tolstoy', name: 'Лев Толстой' }],
      audio: null,
      cover: null,
    });
  });

  it('serves the mp3 and the cover of a track, and its credits in order', async () => {
    const res = await gql<{
      musicTrack: {
        title: string;
        audio: { status: string; url: string; durationMs: number };
        cover: { width: number };
        artists: { slug: string }[];
        styles: { slug: string; artTypes: { slug: string }[] }[];
      };
    }>(`{
      musicTrack(slug: "wave-sound", locale: "de") {
        title
        audio { status url durationMs }
        cover { width }
        artists { slug }
        styles { slug artTypes { slug } }
      }
    }`);
    expect(res.errors).toBeUndefined();
    const track = res.data!.musicTrack;
    expect(track.title).toBe('wave-sound'); // no translation at all: the slug
    expect(track.audio).toEqual({
      status: 'READY',
      url: expect.stringMatching(/\/audio\/x\/track\.0000000a\.mp3$/),
      durationMs: 61_000,
    });
    expect(track.cover).toEqual({ width: 800 });
    expect(track.artists.map((a) => a.slug)).toEqual([
      'katsushika-hokusai',
      'leo-tolstoy',
    ]);
    expect(track.styles).toEqual([
      {
        slug: 'ukiyo-e',
        artTypes: [{ slug: 'graphic-art' }, { slug: 'painting' }],
      },
    ]);
  });

  it('lists and filters tracks, lists genres, and shows an artist’s tracks', async () => {
    const res = await gql<{
      folk: { edges: { node: { slug: string; lyrics: string } }[] };
      all: { edges: unknown[]; pageInfo: { hasNextPage: boolean } };
      musicGenres: { slug: string; name: string }[];
      artist: { musicTracks: { slug: string }[] };
    }>(`{
      folk: musicTracks(filter: { language: "ru", genre: "folk" }, locale: "ru") {
        edges { node { slug lyrics } }
      }
      all: musicTracks(first: 2) { edges { cursor } pageInfo { hasNextPage } }
      musicGenres(locale: "ru") { slug name }
      artist(slug: "leo-tolstoy") { musicTracks { slug } }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.folk.edges).toEqual([
      {
        node: {
          slug: 'volga-boatmen',
          lyrics: expect.stringMatching(/^Эй, ухнем/),
        },
      },
    ]);
    expect(res.data!.all.edges).toHaveLength(2);
    expect(res.data!.all.pageInfo.hasNextPage).toBe(true);
    expect(res.data!.musicGenres).toEqual([
      { slug: 'classical', name: 'Классическая музыка' },
      { slug: 'folk', name: 'Folk' },
    ]);
    expect(res.data!.artist.musicTracks.map((t) => t.slug)).toEqual([
      'wave-sound',
      'waltz-in-f',
    ]);
  });

  it('loads the keywords of a whole page with one query', async () => {
    const spy = vi.spyOn(app.get(LookupsRepository), 'keywordsBy');
    const res = await gql<{ musicTracks: { edges: unknown[] } }>(
      `{ musicTracks { edges { node { keywords { slug } } } } }`,
    );
    expect(res.data!.musicTracks.edges).toHaveLength(3);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it.each([
    [`{ musicTracks(locale: "en-US") { edges { cursor } } }`, /ISO 639/],
    [`{ musicTracks(after: "nope") { edges { cursor } } }`, /Invalid cursor/],
    [
      `{ musicTracks(filter: { yearFrom: 1900, yearTo: 1800 }) { edges { cursor } } }`,
      /yearFrom must not be after yearTo/,
    ],
    [`{ musicGenres(locale: "x1") { slug } }`, /ISO 639/],
  ])('rejects bad input: %s', async (query, message) => {
    const res = await gql(query);
    expect(res.errors?.[0]).toMatchObject({
      message: expect.stringMatching(message),
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('returns an album with its cover and tracks in order, and a track’s album', async () => {
    const res = await gql<{
      musicAlbum: Record<string, unknown>;
      musicAlbums: { edges: { node: { slug: string } }[] };
      musicTrack: { position: number; album: { slug: string } };
      musicTracks: { edges: { node: { slug: string } }[] };
    }>(
      `{
        musicAlbum(slug: "at-yasnaya-polyana", locale: "ru") {
          slug title year { from to }
          cover { width }
          tracks { slug title position }
        }
        musicAlbums(first: 5) { edges { node { slug } } }
        musicTrack(slug: "waltz-in-f") { position album { slug } }
        musicTracks(filter: { album: "at-yasnaya-polyana" }) {
          edges { node { slug } }
        }
      }`,
    );
    expect(res.errors).toBeUndefined();
    expect(res.data!.musicAlbum).toEqual({
      slug: 'at-yasnaya-polyana',
      title: 'At Yasnaya Polyana', // no ru title: English
      year: { from: 1849, to: 1849 },
      cover: { width: expect.any(Number) },
      tracks: [
        { slug: 'volga-boatmen', title: 'Эй, ухнем', position: 1 },
        { slug: 'waltz-in-f', title: 'Вальс фа мажор', position: 2 },
      ],
    });
    expect(res.data!.musicAlbums.edges.map((e) => e.node.slug)).toEqual([
      'at-yasnaya-polyana',
    ]);
    expect(res.data!.musicTrack).toEqual({
      position: 2,
      album: { slug: 'at-yasnaya-polyana' },
    });
    expect(res.data!.musicTracks.edges.map((e) => e.node.slug)).toEqual([
      'volga-boatmen',
      'waltz-in-f',
    ]);
  });

  it('answers null for an unknown track', async () => {
    const res = await gql<{ musicTrack: null }>(
      `{ musicTrack(slug: "nope") { slug } }`,
    );
    expect(res.data!.musicTrack).toBeNull();
  });
});
