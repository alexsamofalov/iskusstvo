import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { BooksRepository } from '../../src/catalog/books/books.repository.js';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { LiteratureRepository } from '../../src/catalog/literature/literature.repository.js';
import { CoreModule } from '../../src/core.module.js';
import { bookPoems, books } from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';
import { MediaRepository } from '../../src/catalog/media/media.repository.js';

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

  it('leaves out a withdrawn book everywhere, and keeps it', async () => {
    const db = getDb(app);
    const withdraw = (reason: string | null) =>
      db
        .update(books)
        .set({ withdrawnReason: reason })
        .where(eq(books.slug, 'tolstoy-and-friends'));
    await withdraw('A contents page only');
    try {
      expect(await repo.findBySlug('tolstoy-and-friends')).toBeUndefined();
      expect(
        slugs(
          (await repo.list({ first: 10, filter: { poem: 'folk-poem' } })).items,
        ),
      ).toEqual([]);
      const { warAndPeace } = literature.novels;
      const editions = await repo.editionsByWork('novel', [warAndPeace.id]);
      expect(editions.get(warAndPeace.id)?.map((e) => e.book.slug)).toEqual([
        'voyna-i-mir-1869',
      ]);
    } finally {
      await withdraw(null);
    }
    expect(await repo.findBySlug('tolstoy-and-friends')).toBeDefined();
  });

  it('documentsById, worksById', async () => {
    const docs = await app
      .get(MediaRepository)
      .documentsById([data.documents.pdf.id]);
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
