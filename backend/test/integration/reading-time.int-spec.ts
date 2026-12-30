import type { INestApplicationContext } from '@nestjs/common';
import { Storage } from '@nestjs/storage';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import { books, documentUploads } from '../../src/db/schema/index.js';
import { ReadingTimeModule } from '../../src/documents/document.module.js';
import { ImagesModule } from '../../src/images/images.module.js';
import {
  ReadingTimeService,
  syncReadingMinutes,
} from '../../src/documents/reading-time.js';
import { WORDS_PER_MINUTE } from '../../src/documents/word-count.js';
import { PUBLIC_DISK } from '../../src/storage/storage.config.js';
import { seedCatalog } from '../helpers/catalog.js';
import { makeEpub, makePdf } from '../helpers/documents.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';

describe('reading time (Postgres, S3)', () => {
  let app: INestApplicationContext;
  let service: ReadingTimeService;
  let data: Awaited<ReturnType<typeof seedBooks>>;
  const db = () => getDb(app);

  const minutesOf = async (slug: string) =>
    (
      await db()
        .select({ m: books.readingMinutes })
        .from(books)
        .where(eq(books.slug, slug))
    )[0]?.m;
  const wordsOf = async (id: string) =>
    (
      await db()
        .select({ w: documentUploads.wordCount })
        .from(documentUploads)
        .where(eq(documentUploads.id, id))
    )[0]?.w;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      // ImagesModule: resetState() empties its queue.
      imports: [CoreModule, ImagesModule, ReadingTimeModule],
    }).compile();
    app = await moduleRef.init();
    service = app.get(ReadingTimeService);
    await resetState(app);
    const catalog = await seedCatalog(db());
    data = await seedBooks(db(), catalog, await seedLiterature(db(), catalog));
    const disk = app.get(Storage).disk(PUBLIC_DISK);
    // Three minutes of words, and a pdf whose pages hold six.
    const words = Array.from({ length: WORDS_PER_MINUTE * 3 }, () => 'word');
    await disk.put(
      data.documents.epub.file!,
      makeEpub([{ href: 'one.xhtml', body: `<p>${words.join(' ')}</p>` }]),
    );
    await disk.put(data.documents.pdf.file!, makePdf(2, 'Call me Ishmael'));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('counts the stored files and sets their books’ reading time', async () => {
    const progress: number[] = [];
    expect(
      await service.countStored({}, (done) => progress.push(done)),
    ).toEqual({ documents: 2, unreadable: 0, books: 2 });
    expect(progress).toEqual([1, 2]);
    expect(await wordsOf(data.documents.epub.id)).toBe(WORDS_PER_MINUTE * 3);
    expect(await wordsOf(data.documents.pdf.id)).toBe(6);
    expect(await minutesOf('dutch-epub')).toBe(3);
    // A few words still take a minute.
    expect(await minutesOf('tolstoy-and-friends')).toBe(1);
    // No file, no reading time.
    expect(await minutesOf('voyna-i-mir-1869')).toBeNull();
  });

  it('skips counted files, unless asked to count them all again', async () => {
    expect(await service.countStored()).toEqual({
      documents: 0,
      unreadable: 0,
      books: 0,
    });
    expect(await service.countStored({ all: true })).toEqual({
      documents: 2,
      unreadable: 0,
      books: 0,
    });
  });

  it('leaves a file it can’t read uncounted, and its book without a time', async () => {
    await app.get(Storage).disk(PUBLIC_DISK).delete(data.documents.pdf.file!);
    expect(await service.countStored({ all: true })).toEqual({
      documents: 2,
      unreadable: 1,
      books: 1,
    });
    expect(await wordsOf(data.documents.pdf.id)).toBeNull();
    expect(await minutesOf('tolstoy-and-friends')).toBeNull();
  });

  it('syncs only the books of one file when given it', async () => {
    await db()
      .update(documentUploads)
      .set({ wordCount: WORDS_PER_MINUTE * 10 });
    expect(
      await syncReadingMinutes(db(), { documentId: data.documents.epub.id }),
    ).toBe(1);
    expect(await minutesOf('dutch-epub')).toBe(10);
    expect(await minutesOf('tolstoy-and-friends')).toBeNull();
  });
});
