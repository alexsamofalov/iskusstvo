import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';
import { LookupsRepository } from '../../src/catalog/lookups/lookups.repository.js';

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

const ARTIST = /* GraphQL */ `
  query ($slug: String!, $locale: String) {
    artist(slug: $slug, locale: $locale) {
      slug
      name
      biography
      birthYear
      deathYear
      styles {
        slug
        name
      }
      countries {
        slug
        name
      }
      professions {
        slug
        name
      }
      keywords {
        slug
      }
      languages {
        code
        name
      }
      images {
        id
      }
      paintings {
        slug
        name
        year {
          from
          to
          circa
        }
        image {
          status
          urls {
            image
          }
        }
      }
    }
  }
`;

const PAINTINGS = /* GraphQL */ `
  query (
    $first: Int
    $after: String
    $filter: PaintingFilter
    $locale: String
  ) {
    paintings(first: $first, after: $after, filter: $filter, locale: $locale) {
      edges {
        node {
          slug
          name
          artists {
            slug
            name
          }
          styles {
            name
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

describe('Catalog GraphQL API (e2e)', () => {
  let app: INestApplication<App>;
  let data: Awaited<ReturnType<typeof seedCatalog>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    await resetState(app);
    data = await seedCatalog(getDb(app));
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

  it('returns an artist with everything linked, in Russian with English fallbacks', async () => {
    const res = await gql<{ artist: Record<string, unknown> }>(ARTIST, {
      slug: 'johannes-vermeer',
      locale: 'ru',
    });
    expect(res.errors).toBeUndefined();
    expect(res.data!.artist).toEqual({
      slug: 'johannes-vermeer',
      name: 'Ян Вермеер',
      biography: 'Painter from Delft.', // no ru biography: English
      birthYear: 1632,
      deathYear: 1675,
      styles: [{ slug: 'baroque', name: 'Барокко' }],
      countries: [{ slug: 'dutch-republic', name: 'Dutch Republic' }],
      professions: [{ slug: 'painter', name: 'Художник' }],
      keywords: [{ slug: 'portrait' }],
      languages: [],
      images: [],
      paintings: [
        {
          slug: 'the-milkmaid',
          name: 'The Milkmaid',
          year: { from: 1657, to: 1658, circa: false },
          image: null,
        },
        {
          slug: 'girl-with-a-pearl-earring',
          name: 'Девушка с жемчужной серёжкой',
          year: { from: 1665, to: 1665, circa: true },
          image: {
            status: 'READY',
            urls: {
              image: expect.stringMatching(
                /\/public\/images\/pearl\/image\.00000001\.avif$/,
              ),
            },
          },
        },
      ],
    });
  });

  it('serves a writer with languages and an artist with images', async () => {
    const tolstoy = await gql<{
      artist: { name: string; languages: unknown[]; professions: unknown[] };
    }>(ARTIST, { slug: 'leo-tolstoy', locale: 'ru' });
    expect(tolstoy.data!.artist).toMatchObject({
      name: 'Лев Толстой',
      languages: [{ code: 'ru', name: 'Русский' }],
      professions: [{ slug: 'writer', name: 'Writer' }],
    });

    const hokusai = await gql<{ artist: { images: { id: string }[] } }>(
      ARTIST,
      { slug: 'katsushika-hokusai' },
    );
    expect(hokusai.data!.artist.images.map((i) => i.id)).toEqual([
      data.images.hokusaiPortrait.id,
      data.images.hokusaiSketch.id,
    ]);
  });

  it('returns a painting by slug with its keywords, artists and image', async () => {
    const res = await gql<{ painting: Record<string, unknown> }>(
      `query ($slug: String!) {
        painting(slug: $slug, locale: "de") {
          name description year { from to circa }
          keywords { slug name weight } artists { slug } image { width height }
        }
      }`,
      { slug: 'the-great-wave' },
    );
    expect(res.data!.painting).toEqual({
      name: 'The Great Wave off Kanagawa', // no de translation: English
      description: null,
      year: { from: 1830, to: 1832, circa: false },
      keywords: [
        { slug: 'waves', name: 'Waves', weight: 5 },
        { slug: 'sea', name: 'Sea', weight: 2 },
      ],
      artists: [{ slug: 'katsushika-hokusai' }],
      image: null,
    });
    const pearl = await gql<{ painting: { image: { width: number } } }>(
      `{ painting(slug: "girl-with-a-pearl-earring") { image { width } } }`,
    );
    expect(pearl.data!.painting.image).toEqual({ width: 800 });
    const missing = await gql<{ painting: null }>(
      `{ painting(slug: "nothing") { slug } }`,
    );
    expect(missing.data!.painting).toBeNull();
  });

  it('returns null for an unknown slug', async () => {
    const res = await gql<{ artist: null }>(ARTIST, { slug: 'nobody' });
    expect(res.data!.artist).toBeNull();
  });

  it('pages and filters paintings', async () => {
    const page1 = await gql<{
      paintings: {
        edges: { node: { slug: string; artists: { name: string }[] } }[];
        pageInfo: { hasNextPage: boolean; endCursor: string };
      };
    }>(PAINTINGS, { first: 2 });
    expect(page1.data!.paintings.edges.map((e) => e.node.slug)).toEqual([
      'anonymous-icon',
      'the-great-wave',
    ]);
    expect(page1.data!.paintings.edges[0].node.artists).toEqual([]);
    expect(page1.data!.paintings.pageInfo.hasNextPage).toBe(true);

    const page2 = await gql<typeof page1.data>(PAINTINGS, {
      first: 2,
      after: page1.data!.paintings.pageInfo.endCursor,
    });
    expect(page2.data!.paintings.edges.map((e) => e.node.slug)).toEqual([
      'the-milkmaid',
      'girl-with-a-pearl-earring',
    ]);
    expect(page2.data!.paintings.pageInfo.hasNextPage).toBe(false);

    const filtered = await gql<typeof page1.data>(PAINTINGS, {
      filter: { style: 'baroque', yearFrom: 1660, artist: null },
      locale: 'ru',
    });
    expect(filtered.data!.paintings.edges).toEqual([
      {
        node: {
          slug: 'girl-with-a-pearl-earring',
          name: 'Девушка с жемчужной серёжкой',
          artists: [{ slug: 'johannes-vermeer', name: 'Ян Вермеер' }],
          styles: [{ name: 'Барокко' }],
        },
      },
    ]);
  });

  it('lists styles with their art types, and the styles of one art type', async () => {
    const res = await gql<{
      all: { slug: string; name: string; artTypes: unknown[] }[];
      music: { slug: string }[];
      artTypes: { slug: string; name: string }[];
    }>(
      `query {
        all: styles(locale: "ru") { slug name artTypes { slug name } }
        music: styles(artType: "music") { slug }
        artTypes(locale: "ru") { slug name }
      }`,
    );
    expect(res.errors).toBeUndefined();
    expect(res.data!.all).toEqual([
      {
        slug: 'baroque',
        name: 'Барокко',
        artTypes: [
          { slug: 'music', name: 'Музыка' },
          { slug: 'painting', name: 'Живопись' },
        ],
      },
      {
        slug: 'ukiyo-e',
        name: 'Укиё-э',
        artTypes: [
          { slug: 'graphic-art', name: 'Graphic art' }, // no ru name: English
          { slug: 'painting', name: 'Живопись' },
        ],
      },
    ]);
    expect(res.data!.music).toEqual([{ slug: 'baroque' }]);
    expect(res.data!.artTypes.map((t) => t.slug)).toEqual([
      'graphic-art',
      'music',
      'painting',
    ]);
  });

  it('loads the art types of nested styles in one query', async () => {
    const artTypesByStyle = vi.spyOn(
      app.get(LookupsRepository),
      'artTypesByStyle',
    );
    const res = await gql<{
      artists: {
        edges: { node: { styles: { artTypes: { slug: string }[] }[] } }[];
      };
    }>(`query { artists { edges { node { styles { artTypes { slug } } } } } }`);
    expect(res.errors).toBeUndefined();
    const vermeer = res.data!.artists.edges.at(-1)!.node;
    expect(vermeer.styles[0].artTypes.map((t) => t.slug)).toEqual([
      'music',
      'painting',
    ]);
    expect(artTypesByStyle).toHaveBeenCalledTimes(1);
    artTypesByStyle.mockRestore();
  });

  it('filters artists', async () => {
    const res = await gql<{
      artists: { edges: { node: { slug: string } }[] };
    }>(
      `query { artists(filter: { profession: "painter" }) { edges { node { slug } } } }`,
    );
    expect(res.data!.artists.edges.map((e) => e.node.slug)).toEqual([
      'katsushika-hokusai',
      'johannes-vermeer',
    ]);
  });

  it('loads a nested field of a whole page with one query (no N+1)', async () => {
    const termsBy = vi.spyOn(app.get(LookupsRepository), 'termsBy');
    const res = await gql<{
      artists: { edges: { node: { styles: unknown[] } }[] };
    }>(`query { artists { edges { node { styles { slug } } } } }`);
    expect(res.data!.artists.edges).toHaveLength(3);
    expect(termsBy).toHaveBeenCalledTimes(1);
    expect(termsBy.mock.calls[0][1]).toHaveLength(3);
    termsBy.mockRestore();
  });

  it.each([
    [`{ artists(locale: "en-US") { edges { cursor } } }`, /ISO 639/],
    [`{ styles(locale: "xx-YY") { slug } }`, /ISO 639/],
    [`{ artists(first: 0) { edges { cursor } } }`, /between 1 and 100/],
    [`{ paintings(after: "nope") { edges { cursor } } }`, /Invalid cursor/],
    [
      `{ paintings(filter: { yearFrom: 1900, yearTo: 1800 }) { edges { cursor } } }`,
      /yearFrom must not be after yearTo/,
    ],
  ])('rejects bad input: %s', async (query, message) => {
    const res = await gql(query);
    expect(res.errors?.[0]).toMatchObject({
      message: expect.stringMatching(message),
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('returns provenance: facts, museum, sources, image rights and related artists', async () => {
    const res = await gql<{
      painting: Record<string, unknown>;
      artist: Record<string, unknown>;
      museums: unknown[];
      paintings: { edges: { node: { slug: string } }[] };
    }>(`{
      painting(slug: "girl-with-a-pearl-earring", locale: "ru") {
        medium inventoryNumber wikidataId
        dimensions { widthCm heightCm }
        museum { slug name wikidataId country { slug } }
        sources { source externalId url }
        image { license credit sourcePageUrl }
      }
      artist(slug: "johannes-vermeer") {
        wikidataId
        sources { source externalId }
        teachers { slug }
        students { slug }
        influencedBy { slug }
        influenced { slug }
      }
      museums(locale: "ru") { slug name }
      paintings(filter: { museum: "mauritshuis" }) { edges { node { slug } } }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.painting).toEqual({
      medium: 'Холст, масло',
      inventoryNumber: '670',
      wikidataId: 'Q185372',
      dimensions: { widthCm: 39, heightCm: 44.5 },
      museum: {
        slug: 'mauritshuis',
        name: 'Маурицхёйс',
        wikidataId: 'Q221092',
        country: { slug: 'dutch-republic' },
      },
      sources: [
        { source: 'mauritshuis', externalId: '670', url: null },
        {
          source: 'wikidata',
          externalId: 'Q185372',
          url: 'https://www.wikidata.org/wiki/Q185372',
        },
      ],
      image: {
        license: 'PD',
        credit: 'Mauritshuis',
        sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Pearl.jpg',
      },
    });
    expect(res.data!.artist).toEqual({
      wikidataId: 'Q41264',
      sources: [{ source: 'wikidata', externalId: 'Q41264' }],
      teachers: [{ slug: 'katsushika-hokusai' }],
      students: [],
      influencedBy: [],
      influenced: [],
    });
    expect(res.data!.museums).toEqual([
      { slug: 'mauritshuis', name: 'Маурицхёйс' },
    ]);
    expect(res.data!.paintings.edges).toEqual([
      { node: { slug: 'girl-with-a-pearl-earring' } },
    ]);

    const milkmaid = await gql<{ painting: Record<string, unknown> }>(
      `{ painting(slug: "the-milkmaid") { medium dimensions { widthCm } museum { slug } sources { source } } }`,
    );
    expect(milkmaid.data!.painting).toEqual({
      medium: null,
      dimensions: null,
      museum: null,
      sources: [],
    });
  });
});
