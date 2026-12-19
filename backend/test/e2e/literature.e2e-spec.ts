import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { LiteratureRepository } from '../../src/catalog/literature.repository.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

describe('Novels and poems GraphQL API (real Postgres)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    await resetState(app);
    const catalog = await seedCatalog(getDb(app));
    await seedLiterature(getDb(app), catalog);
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

  it('returns a novel with its original language and links, in Russian', async () => {
    const res = await gql<{ novel: Record<string, unknown> }>(
      `query ($slug: String!) {
        novel(slug: $slug, locale: "ru") {
          slug title description year { from to circa }
          originalLanguage { code name }
          styles { slug } keywords { slug name weight } artists { slug name }
        }
      }`,
      { slug: 'war-and-peace' },
    );
    expect(res.errors).toBeUndefined();
    expect(res.data!.novel).toEqual({
      slug: 'war-and-peace',
      title: 'Война и мир',
      description: 'Роман-эпопея о войне 1812 года.',
      year: { from: 1863, to: 1869, circa: false },
      originalLanguage: { code: 'ru', name: 'Русский' },
      styles: [],
      keywords: [
        { slug: 'waves', name: 'Волны', weight: 3 },
        { slug: 'sea', name: 'Sea', weight: 1 },
      ],
      artists: [{ slug: 'leo-tolstoy', name: 'Лев Толстой' }],
    });
  });

  it('returns a poem with co-authors in credit order', async () => {
    const res = await gql<{ poem: Record<string, unknown> }>(`{
      poem(slug: "the-wave") {
        title year { from circa } originalLanguage { code name }
        styles { slug } artists { slug }
      }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.poem).toEqual({
      title: 'The Wave',
      year: { from: 1831, circa: true },
      originalLanguage: { code: 'en', name: 'English' },
      styles: [{ slug: 'ukiyo-e' }],
      artists: [{ slug: 'katsushika-hokusai' }, { slug: 'leo-tolstoy' }],
    });
  });

  it('lists and filters novels and poems, and shows an artist’s works', async () => {
    const res = await gql<{
      russian: { edges: { node: { slug: string } }[] };
      all: { edges: unknown[]; pageInfo: { hasNextPage: boolean } };
      poems: { edges: { node: { slug: string } }[] };
      artist: { novels: { title: string }[]; poems: { slug: string }[] };
    }>(`{
      russian: novels(filter: { language: "ru", yearFrom: 1870 }) {
        edges { node { slug } }
      }
      all: novels(first: 2) { edges { cursor } pageInfo { hasNextPage } }
      poems(filter: { artist: "katsushika-hokusai" }) { edges { node { slug } } }
      artist(slug: "leo-tolstoy", locale: "ru") {
        novels { title }
        poems { slug }
      }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.russian.edges).toEqual([
      { node: { slug: 'anna-karenina' } },
    ]);
    expect(res.data!.all.edges).toHaveLength(2);
    expect(res.data!.all.pageInfo.hasNextPage).toBe(true);
    expect(res.data!.poems.edges).toEqual([{ node: { slug: 'the-wave' } }]);
    expect(res.data!.artist).toEqual({
      novels: [{ title: 'Война и мир' }, { title: 'Анна Каренина' }],
      poems: [{ slug: 'the-wave' }],
    });
  });

  it('loads the keywords and languages of a whole page with one query each', async () => {
    const repo = app.get(LiteratureRepository);
    const keywords = vi.spyOn(repo, 'keywordsByWork');
    const languages = vi.spyOn(repo, 'languagesByCode');
    const res = await gql<{ novels: { edges: unknown[] } }>(
      `{ novels { edges { node { keywords { slug } originalLanguage { code } } } } }`,
    );
    expect(res.data!.novels.edges).toHaveLength(3);
    expect(keywords).toHaveBeenCalledTimes(1);
    expect(languages).toHaveBeenCalledTimes(1);
    expect(languages).toHaveBeenCalledWith(['nl', 'ru']); // newest first, each code once;
    keywords.mockRestore();
    languages.mockRestore();
  });

  it.each([
    [`{ novels(locale: "en-US") { edges { cursor } } }`, /ISO 639/],
    [`{ poems(after: "nope") { edges { cursor } } }`, /Invalid cursor/],
    [
      `{ novels(filter: { yearFrom: 1900, yearTo: 1800 }) { edges { cursor } } }`,
      /yearFrom must not be after yearTo/,
    ],
  ])('rejects bad input: %s', async (query, message) => {
    const res = await gql(query);
    expect(res.errors?.[0]).toMatchObject({
      message: expect.stringMatching(message),
      extensions: { code: 'BAD_USER_INPUT' },
    });
  });

  it('answers null for an unknown novel or poem', async () => {
    const res = await gql<{ novel: null; poem: null }>(
      `{ novel(slug: "nope") { slug } poem(slug: "war-and-peace") { slug } }`,
    );
    expect(res.data).toEqual({ novel: null, poem: null });
  });
});
