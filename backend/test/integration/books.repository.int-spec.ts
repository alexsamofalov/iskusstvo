import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { BooksRepository } from '../../src/catalog/books.repository.js';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { CatalogRepository } from '../../src/catalog/catalog.repository.js';
import { LiteratureRepository } from '../../src/catalog/literature.repository.js';
import { CoreModule } from '../../src/core.module.js';
import { bookPoems } from '../../src/db/schema.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';

describe('BooksRepository (Postgres)', () => {
  let app: INestApplicationContext;
  let repo: BooksRepository;
  let catalog: Awaited<ReturnType<typeof seedCatalog>>;
  let literature: Awaited<ReturnType<typeof seedLiterature>>;
  let data: Awaited<ReturnType<typeof seedBooks>>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, CatalogModule],
    }).compile();
    app = await moduleRef.init();
    repo = app.get(BooksRepository);
    await resetState(app);
    catalog = await seedCatalog(getDb(app));
    literature = await seedLiterature(getDb(app), catalog);
    data = await seedBooks(getDb(app), catalog, literature);
  });

  afterAll(async () => {
    await app?.close();
  });

  const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

  it('finds a book by slug, as printed', async () => {
    expect(await repo.findBySlug('tolstoy-and-friends')).toMatchObject({
      title: 'Tolstoy and Friends',
      languageCode: 'en',
      isbn: '978-0-00-000000-2',
      documentId: data.documents.pdf.id,
    });
    expect(await repo.findBySlug('nope')).toBeUndefined();
  });

  it('lists newest first and pages by id', async () => {
    const page1 = await repo.list({ first: 2 });
    expect(slugs(page1.items)).toEqual(['dutch-epub', 'tolstoy-and-friends']);
    expect(page1.hasNextPage).toBe(true);
    const page2 = await repo.list({ first: 2, after: page1.items[1].id });
    expect(slugs(page2.items)).toEqual(['voyna-i-mir-1869']);
  });

  it.each([
    [{ language: 'ru' }, ['voyna-i-mir-1869']],
    [{ artist: 'johannes-vermeer' }, ['tolstoy-and-friends']],
    [{ novel: 'war-and-peace' }, ['tolstoy-and-friends', 'voyna-i-mir-1869']],
    [{ poem: 'folk-poem' }, ['tolstoy-and-friends']],
    [{ novel: 'war-and-peace', language: 'en' }, ['tolstoy-and-friends']],
    [{ novel: 'anna-karenina' }, []],
  ])('filters by %o', async (filter, expected) => {
    expect(slugs((await repo.list({ first: 10, filter })).items)).toEqual(
      expected,
    );
  });

  it('contentsByBook: novels and poems together, in position order', async () => {
    const { collection, dutchEpub } = data.books;
    const { warAndPeace, dutch } = literature.novels;
    const { wavePoem, folkPoem } = literature.poems;
    const contents = await repo.contentsByBook([collection.id, dutchEpub.id]);
    expect(contents.get(collection.id)).toEqual([
      {
        kind: 'novel',
        workId: warAndPeace.id,
        position: 0,
        pageStart: 5,
        pageEnd: 900,
        workLanguageCode: 'ru',
      },
      {
        kind: 'poem',
        workId: wavePoem.id,
        position: 1,
        pageStart: 901,
        pageEnd: 902,
        workLanguageCode: 'en',
      },
      {
        kind: 'poem',
        workId: folkPoem.id,
        position: 2,
        pageStart: 903,
        pageEnd: 903,
        workLanguageCode: 'ru',
      },
    ]);
    expect(contents.get(dutchEpub.id)).toEqual([
      expect.objectContaining({
        workId: dutch.id,
        pageStart: null,
        pageEnd: null,
      }),
    ]);
  });

  it('editionsByWork: earliest first, optionally in one language', async () => {
    const { warAndPeace, anna } = literature.novels;
    const all = await repo.editionsByWork('novel', [warAndPeace.id, anna.id]);
    expect(all.get(warAndPeace.id)?.map((e) => e.book.slug)).toEqual([
      'voyna-i-mir-1869',
      'tolstoy-and-friends',
    ]);
    expect(all.get(warAndPeace.id)?.[1]).toMatchObject({
      pageStart: 5,
      pageEnd: 900,
    });
    expect(all.get(anna.id)).toEqual([]);

    const english = await repo.editionsByWork('novel', [warAndPeace.id], 'en');
    expect(english.get(warAndPeace.id)?.map((e) => e.book.slug)).toEqual([
      'tolstoy-and-friends',
    ]);
    const poems = await repo.editionsByWork('poem', [
      literature.poems.wavePoem.id,
    ]);
    expect(poems.get(literature.poems.wavePoem.id)).toHaveLength(1);
  });

  it('booksByArtist, artistsByWork for books, documentsById, worksById', async () => {
    const { vermeer, tolstoy } = catalog.artists;
    const { collection } = data.books;
    const byArtist = await repo.booksByArtist([vermeer.id, tolstoy.id]);
    expect(slugs(byArtist.get(vermeer.id)!)).toEqual(['tolstoy-and-friends']);
    expect(byArtist.get(tolstoy.id)).toEqual([]); // authors credit the works, not books

    const credits = await app
      .get(CatalogRepository)
      .artistsByWork('book', [collection.id], 'en');
    expect(slugs(credits.get(collection.id)!)).toEqual(['johannes-vermeer']);

    const docs = await repo.documentsById([data.documents.pdf.id]);
    expect(docs.get(data.documents.pdf.id)).toMatchObject({ pageCount: 950 });

    const works = await app
      .get(LiteratureRepository)
      .worksById('poem', [literature.poems.folkPoem.id], 'ru');
    expect(works.get(literature.poems.folkPoem.id)?.title).toBe(
      'Народный стих',
    );
  });

  it('finds page ranges past the last page of the pdf', async () => {
    expect(await repo.pageRangeProblems()).toEqual([]);
    const { collection } = data.books;
    const { folkPoem } = literature.poems;
    const db = getDb(app);
    const where = eq(bookPoems.workId, folkPoem.id);
    await db.update(bookPoems).set({ pageEnd: 960 }).where(where);
    try {
      expect(await repo.pageRangeProblems()).toEqual([
        {
          bookId: collection.id,
          kind: 'poem',
          workId: folkPoem.id,
          pageEnd: 960,
          pageCount: 950,
        },
      ]);
    } finally {
      await db.update(bookPoems).set({ pageEnd: 903 }).where(where);
    }
  });
});
