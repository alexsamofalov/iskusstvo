import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';
import { eq } from 'drizzle-orm';
import {
  books,
  bookSources,
  imageUploads,
  novels,
  novelSources,
} from '../../src/db/schema/index.js';
import { LookupsRepository } from '../../src/catalog/lookups/lookups.repository.js';

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}

describe('Novels, poems and books GraphQL API (real Postgres)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    await resetState(app);
    const catalog = await seedCatalog(getDb(app));
    const literature = await seedLiterature(getDb(app), catalog);
    await seedBooks(getDb(app), catalog, literature);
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
    const keywords = vi.spyOn(app.get(LookupsRepository), 'keywordsBy');
    const languages = vi.spyOn(app.get(LookupsRepository), 'languagesByCode');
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

  it('tells where a novel and a book came from', async () => {
    const db = getDb(app);
    const [novel] = await db
      .select({ id: novels.id })
      .from(novels)
      .where(eq(novels.slug, 'war-and-peace'));
    const [book] = await db
      .select({ id: books.id })
      .from(books)
      .where(eq(books.slug, 'tolstoy-and-friends'));
    await db.insert(novelSources).values({
      ownerId: novel.id,
      source: 'wikidata',
      externalId: 'Q161531',
      url: 'https://www.wikidata.org/wiki/Q161531',
    });
    await db.insert(bookSources).values({
      ownerId: book.id,
      source: 'gutenberg',
      externalId: '2600',
      url: 'https://www.gutenberg.org/ebooks/2600',
    });
    const res = await gql<{
      novel: { sources: unknown[] };
      book: { sources: unknown[] };
    }>(`{
      novel(slug: "war-and-peace") { sources { source externalId url } }
      book(slug: "tolstoy-and-friends") { sources { source externalId } }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.novel.sources).toEqual([
      {
        source: 'wikidata',
        externalId: 'Q161531',
        url: 'https://www.wikidata.org/wiki/Q161531',
      },
    ]);
    expect(res.data!.book.sources).toEqual([
      { source: 'gutenberg', externalId: '2600' },
    ]);
  });

  it('shows the picture of a novel, and none for a poem without one', async () => {
    const [image] = await getDb(app)
      .insert(imageUploads)
      .values({
        originalUrl: 'https://example.com/war-and-peace-1869.jpg',
        status: 'ready',
        width: 600,
        height: 900,
        ratio: 600 / 900,
        image: 'images/wp/image.00000001.avif',
        license: 'pd',
        credit: 'Wikimedia Commons',
      })
      .returning();
    await getDb(app)
      .update(novels)
      .set({ imageId: image!.id })
      .where(eq(novels.slug, 'war-and-peace'));
    const res = await gql<{
      novel: { image: { width: number; license: string } };
      poems: { edges: { node: { image: null } }[] };
    }>(`{
      novel(slug: "war-and-peace") { image { width license } }
      poems(first: 1) { edges { node { image { width } } } }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.novel.image).toEqual({ width: 600, license: 'PD' });
    expect(res.data!.poems.edges[0]!.node.image).toBeNull();
  });

  it('answers null for an unknown novel or poem', async () => {
    const res = await gql<{ novel: null; poem: null }>(
      `{ novel(slug: "nope") { slug } poem(slug: "war-and-peace") { slug } }`,
    );
    expect(res.data).toEqual({ novel: null, poem: null });
  });

  it('returns a book with its file and contents, marking translations', async () => {
    const res = await gql<{ book: Record<string, unknown> }>(`{
      book(slug: "tolstoy-and-friends", locale: "ru") {
        title subtitle isbn year { from }
        language { code name }
        file { format pageCount url }
        cover { width }
        contents {
          position pageStart pageEnd isTranslation
          novel { title originalLanguage { code } }
          poem { title }
        }
      }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.book).toEqual({
      title: 'Tolstoy and Friends', // as printed, whatever the locale
      subtitle: 'A novel and two poems',
      isbn: '978-0-00-000000-2',
      year: { from: 2001 },
      language: { code: 'en', name: 'Английский' }, // names follow the locale
      file: {
        format: 'PDF',
        pageCount: 950,
        url: expect.stringMatching(/\/books\/x\/book\.0000000b\.pdf$/),
      },
      cover: { width: 800 },
      contents: [
        {
          position: 0,
          pageStart: 5,
          pageEnd: 900,
          isTranslation: true, // a Russian novel in an English book
          novel: { title: 'Война и мир', originalLanguage: { code: 'ru' } },
          poem: null,
        },
        {
          position: 1,
          pageStart: 901,
          pageEnd: 902,
          isTranslation: false,
          novel: null,
          poem: { title: 'The Wave' },
        },
        {
          position: 2,
          pageStart: 903,
          pageEnd: 903,
          isTranslation: true,
          novel: null,
          poem: { title: 'Народный стих' },
        },
      ],
    });
  });

  it('finds the editions of a work, in a language: "War and Peace in English"', async () => {
    const res = await gql<{
      novel: {
        all: { book: { slug: string }; isTranslation: boolean }[];
        english: { book: { slug: string }; pageStart: number }[];
      };
      epub: { contents: { pageStart: null; novel: { slug: string } }[] };
    }>(`{
      novel(slug: "war-and-peace") {
        all: books { book { slug } isTranslation }
        english: books(language: "en") { book { slug } pageStart }
      }
      epub: book(slug: "dutch-epub") { contents { pageStart novel { slug } } }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.novel.all).toEqual([
      { book: { slug: 'voyna-i-mir-1869' }, isTranslation: false },
      { book: { slug: 'tolstoy-and-friends' }, isTranslation: true },
    ]);
    expect(res.data!.novel.english).toEqual([
      { book: { slug: 'tolstoy-and-friends' }, pageStart: 5 },
    ]);
    expect(res.data!.epub.contents).toEqual([
      { pageStart: null, novel: { slug: 'dutch-novel' } },
    ]);
  });

  it('lists and filters books', async () => {
    const res = await gql<{
      books: { edges: { node: { slug: string } }[] };
      all: { pageInfo: { hasNextPage: boolean } };
    }>(`{
      books(filter: { poem: "the-wave" }) { edges { node { slug } } }
      all: books(first: 2) { pageInfo { hasNextPage } }
    }`);
    expect(res.errors).toBeUndefined();
    expect(res.data!.books.edges).toEqual([
      { node: { slug: 'tolstoy-and-friends' } },
    ]);
    expect(res.data!.all.pageInfo.hasNextPage).toBe(true);
  });

  it('answers null for an unknown book, and rejects a bad locale', async () => {
    const res = await gql<{ book: null }>(`{ book(slug: "nope") { slug } }`);
    expect(res.data!.book).toBeNull();
    const bad = await gql(`{ books(locale: "xx-1") { edges { cursor } } }`);
    expect(bad.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
  });

  it('returns a poem kept as text, marked with its language', async () => {
    const res = await gql<{
      poem: {
        texts: {
          text: string;
          isTranslation: boolean;
          language: { code: string; name: string };
        }[];
        ru: { language: { code: string } }[];
      };
    }>(
      `{ poem(slug: "the-wave", locale: "ru") {
          texts { text isTranslation language { code name } }
          ru: texts(language: "ru") { language { code } }
        } }`,
    );
    expect(res.errors).toBeUndefined();
    expect(res.data!.poem.texts).toEqual([
      {
        text: 'The wave rises,\nthe wave falls.',
        isTranslation: false,
        language: { code: 'en', name: 'Английский' },
      },
      {
        text: 'Волна встаёт,\nволна уходит.',
        isTranslation: true,
        language: { code: 'ru', name: 'Русский' },
      },
    ]);
    expect(res.data!.poem.ru).toEqual([{ language: { code: 'ru' } }]);

    const bad = await gql(
      `{ poem(slug: "the-wave") { texts(language: "Russian") { text } } }`,
    );
    expect(bad.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
  });
});
