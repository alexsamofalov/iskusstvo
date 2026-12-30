import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import {
  artistLanguages,
  bookNovels,
  bookPoems,
  books,
  bookSources,
  documentUploads,
  languages,
  novelArtists,
  novels,
  novelSources,
  novelTranslations,
  poems,
  poemSources,
  poemTexts,
} from '../../src/db/schema/index.js';
import { DocumentModule } from '../../src/documents/document.module.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { LiteratureIngestService } from '../../src/scraping/literature/literature-ingest.service.js';
import type { BookEdition } from '../../src/scraping/literature/literature-source.js';
import type { PainterRef } from '../../src/scraping/scraped.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';

const edition = (
  id: string,
  extra: Partial<BookEdition> = {},
): BookEdition => ({
  record: {
    source: 'gutenberg',
    externalId: id,
    url: `https://www.gutenberg.org/ebooks/${id}`,
  },
  work: {
    record: {
      source: 'wikidata',
      externalId: 'Q161531',
      url: 'https://www.wikidata.org/wiki/Q161531',
    },
    kind: 'novel',
    titles: { en: 'War and Peace' },
    language: { code: 'ru', name: 'Russian' },
    years: { from: 1869, to: 1869 },
  },
  languageCode: 'en',
  title: 'War and Peace',
  document: {
    url: `https://www.gutenberg.org/cache/epub/${id}/pg${id}-images-3.epub`,
    license: 'pd',
    credit: 'Project Gutenberg',
    pageUrl: `https://www.gutenberg.org/ebooks/${id}`,
  },
  ...extra,
});

describe('LiteratureIngestService (Postgres)', () => {
  let app: INestApplicationContext;
  let ingest: LiteratureIngestService;
  let writer: PainterRef;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, DocumentModule],
      providers: [LiteratureIngestService],
    }).compile();
    app = await moduleRef.init();
    ingest = app.get(LiteratureIngestService);
    await resetState(app);
    const catalog = await seedCatalog(getDb(app));
    writer = {
      artistId: catalog.artists.tolstoy.id,
      slug: 'leo-tolstoy',
      wikidataId: 'Q7243',
      names: { en: 'Leo Tolstoy' },
      birthYear: 1828,
      deathYear: 1910,
      sourceIds: {},
    };
  });

  afterAll(async () => {
    await app?.close();
  });

  const db = () => getDb(app);

  it('makes the work, the English book and its epub with its license, once', async () => {
    const first = await ingest.ingest(writer, edition('2600'));
    expect(first.created).toBe(true);
    const again = await ingest.ingest(writer, edition('2600'));
    expect(again).toEqual({ ...first, created: false });

    const [novel] = await db()
      .select()
      .from(novels)
      .where(eq(novels.id, first.workId));
    expect(novel).toMatchObject({
      slug: 'war-and-peace-leo-tolstoy',
      languageCode: 'ru',
      wikidataId: 'Q161531',
      yearFrom: 1869,
    });
    expect(
      await db()
        .select({ title: novelTranslations.title })
        .from(novelTranslations)
        .where(eq(novelTranslations.ownerId, first.workId)),
    ).toEqual([{ title: 'War and Peace' }]);
    expect(
      await db()
        .select({ artistId: novelArtists.artistId })
        .from(novelArtists)
        .where(eq(novelArtists.workId, first.workId)),
    ).toEqual([{ artistId: writer.artistId }]);

    const [book] = await db()
      .select()
      .from(books)
      .where(eq(books.id, first.bookId!));
    expect(book).toMatchObject({ languageCode: 'en', title: 'War and Peace' });
    const [file] = await db()
      .select()
      .from(documentUploads)
      .where(eq(documentUploads.id, book!.documentId!));
    expect(file).toMatchObject({
      originalUrl:
        'https://www.gutenberg.org/cache/epub/2600/pg2600-images-3.epub',
      license: 'pd',
      credit: 'Project Gutenberg',
      sourcePageUrl: 'https://www.gutenberg.org/ebooks/2600',
    });
    expect(
      await db()
        .select({ workId: bookNovels.workId })
        .from(bookNovels)
        .where(eq(bookNovels.bookId, first.bookId!)),
    ).toEqual([{ workId: first.workId }]);
    expect(
      await db()
        .select({ source: bookSources.source, id: bookSources.externalId })
        .from(bookSources)
        .where(eq(bookSources.ownerId, first.bookId!)),
    ).toEqual([{ source: 'gutenberg', id: '2600' }]);
  });

  it('puts another translation of the work in another book of the same work', async () => {
    const maude = await ingest.ingest(writer, edition('2600'));
    const other = await ingest.ingest(
      writer,
      edition('99001', { title: 'War and Peace (another translation)' }),
    );
    expect(other.created).toBe(true);
    expect(other.workId).toBe(maude.workId);
    expect(other.bookId).not.toBe(maude.bookId);
  });

  it('finds a work with no Wikidata item by the writer and its title', async () => {
    const work = {
      kind: 'novel' as const,
      titles: { en: 'Master and Man' },
      language: { code: 'ru', name: 'Russian' },
    };
    const a = await ingest.ingest(
      writer,
      edition('986', {
        work: { ...work, record: { source: 'gutenberg', externalId: '986' } },
      }),
    );
    const b = await ingest.ingest(
      writer,
      edition('99002', {
        work: {
          ...work,
          titles: { en: 'Master and man' },
          record: { source: 'gutenberg', externalId: '99002' },
        },
      }),
    );
    expect(b.workId).toBe(a.workId);
    expect(
      await db()
        .select({ id: novelSources.externalId })
        .from(novelSources)
        .where(eq(novelSources.ownerId, a.workId)),
    ).toEqual(expect.arrayContaining([{ id: '986' }, { id: '99002' }]));
  });

  it('adds a language the catalog lacks, not as a locale, and keeps poems apart', async () => {
    const result = await ingest.ingest(
      writer,
      edition('228', {
        title: 'The Aeneid',
        work: {
          record: { source: 'wikidata', externalId: 'Q47270' },
          kind: 'poem',
          titles: { en: 'Aeneid' },
          language: { code: 'la', name: 'Latin' },
        },
      }),
    );
    const [latin] = await db()
      .select()
      .from(languages)
      .where(eq(languages.code, 'la'));
    expect(latin).toEqual({
      code: 'la',
      names: { en: 'Latin' },
      isLocale: false,
    });
    const [poem] = await db()
      .select()
      .from(poems)
      .where(eq(poems.id, result.workId));
    expect(poem).toMatchObject({ languageCode: 'la', wikidataId: 'Q47270' });
    expect(
      await db()
        .select({ workId: bookPoems.workId })
        .from(bookPoems)
        .where(eq(bookPoems.bookId, result.bookId!)),
    ).toEqual([{ workId: result.workId }]);
  });

  it('keeps a work the kind another source filed it under', async () => {
    const aeneid = {
      record: { source: 'wikidata', externalId: 'Q47270' },
      titles: { en: 'Aeneid' },
      language: { code: 'la', name: 'Latin' },
    };
    const poem = await ingest.ingest(
      writer,
      edition('99004', { work: { ...aeneid, kind: 'poem' } }),
    );
    const asNovel = await ingest.ingest(
      writer,
      edition('99005', { work: { ...aeneid, kind: 'novel' } }),
    );
    expect(asNovel.workId).toBe(poem.workId);
    expect(
      await db()
        .select({ id: novels.id })
        .from(novels)
        .where(eq(novels.wikidataId, 'Q47270')),
    ).toEqual([]);
  });

  it('records the languages a writer wrote in, adding those the catalog lacks', async () => {
    const writes = [
      { code: 'ru', name: 'Russian' },
      { code: 'cu', name: 'Church Slavonic' },
      { code: 'not a code', name: '?' },
    ];
    await ingest.saveLanguages(writer.artistId, writes);
    await ingest.saveLanguages(writer.artistId, writes);
    const rows = await db()
      .select({ code: artistLanguages.languageCode })
      .from(artistLanguages)
      .where(eq(artistLanguages.artistId, writer.artistId));
    expect(rows.map((r) => r.code).toSorted()).toEqual(['cu', 'ru']);
    const [slavonic] = await db()
      .select()
      .from(languages)
      .where(eq(languages.code, 'cu'));
    expect(slavonic).toMatchObject({ isLocale: false });
  });

  it('keeps a short poem as its text, with no book and no file', async () => {
    const text = 'White gleams the lonely sail\nIn the blue mist of the sea';
    const sail = {
      record: {
        source: 'wikisource',
        externalId: 'en:The Sail (Lermontov)',
        url: 'https://en.wikisource.org/wiki/The_Sail_(Lermontov)',
      },
      work: {
        record: {
          source: 'wikidata',
          externalId: 'Q4351890',
          url: 'https://www.wikidata.org/wiki/Q4351890',
        },
        kind: 'poem' as const,
        titles: { en: 'The Sail' },
        language: { code: 'ru', name: 'Russian' },
      },
      languageCode: 'en',
      title: 'The Sail',
      text,
    };
    const booksBefore = await db().$count(books);
    const first = await ingest.ingest(writer, sail);
    expect(first).toMatchObject({ bookId: null, created: true });
    expect(await ingest.ingest(writer, sail)).toMatchObject({
      workId: first.workId,
      created: false,
    });
    expect(await db().$count(books)).toBe(booksBefore);
    expect(
      await db()
        .select({ language: poemTexts.languageCode, text: poemTexts.text })
        .from(poemTexts)
        .where(eq(poemTexts.poemId, first.workId)),
    ).toEqual([{ language: 'en', text }]);
    expect(
      await db()
        .select({ id: poemSources.externalId })
        .from(poemSources)
        .where(eq(poemSources.ownerId, first.workId)),
    ).toEqual(
      expect.arrayContaining([
        { id: 'Q4351890' },
        { id: 'en:The Sail (Lermontov)' },
      ]),
    );
  });

  it('gives a new book the reading time of a file that is ready already', async () => {
    const ready = edition('99104');
    await db()
      .insert(documentUploads)
      .values({
        originalUrl: ready.document.url,
        status: 'ready',
        format: 'epub',
        file: 'books/z/book.0000000d.epub',
        wordCount: 238 * 42,
      });
    const { bookId } = await ingest.ingest(writer, ready);
    const [book] = await db()
      .select({ readingMinutes: books.readingMinutes })
      .from(books)
      .where(eq(books.id, bookId!));
    expect(book).toEqual({ readingMinutes: 42 });
  });

  it('refuses a file that is not free', async () => {
    await expect(
      ingest.ingest(
        writer,
        edition('99003', {
          document: {
            url: 'https://example.com/a.epub',
            license: 'cc-by' as 'pd',
          },
        }),
      ),
    ).rejects.toThrow('not free');
  });
});
