import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, isNotNull } from 'drizzle-orm';
import { vi } from 'vitest';
import { CoreModule } from '../../src/core.module.js';
import {
  artistImages,
  artists,
  books,
  imageUploads,
  novels,
  poems,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { PicturesService } from '../../src/scraping/pictures/pictures.service.js';
import { SourceHttp } from '../../src/scraping/source-http.js';
import {
  type CommonsFile,
  WikidataClient,
} from '../../src/scraping/wikidata/wikidata.client.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { getDb, resetState } from '../helpers/services.js';

const FILE_PATH = 'http://commons.wikimedia.org/wiki/Special:FilePath/';
const file = (name: string, license: string): CommonsFile => ({
  title: `File:${name}`,
  url: `https://upload.wikimedia.org/${name.replace(/ /g, '_')}`,
  pageUrl: `https://commons.wikimedia.org/wiki/File:${name.replace(/ /g, '_')}`,
  license,
  artist: 'Unknown',
});
const FILES = new Map([
  ['Cover.jpg', file('Cover.jpg', 'cc-by-sa-4.0')],
  ['War and Peace 1869.jpg', file('War and Peace 1869.jpg', 'pd')],
  ['Vermeer.jpg', file('Vermeer.jpg', 'pd')],
]);

describe('PicturesService (Postgres)', () => {
  let app: INestApplicationContext;
  let pictures: PicturesService;
  const sparql = vi.fn(async (query: string) =>
    [
      // War and Peace: its own file isn't free, its article's image is.
      { w: 'Q161531', own: `${FILE_PATH}Cover.jpg`, article: 'War and Peace' },
      { w: 'Q41264', own: `${FILE_PATH}Vermeer.jpg` },
      { w: 'Q999' }, // The Wave: nothing at all
    ].filter((r) => query.includes(`wd:${r.w}`)),
  );
  const json = vi.fn(async () => ({
    query: {
      pages: [{ title: 'War and Peace', pageimage: 'War_and_Peace_1869.jpg' }],
    },
  }));

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule],
      providers: [
        PicturesService,
        {
          provide: WikidataClient,
          useValue: {
            sparql,
            commonsFiles: async (names: string[]) =>
              new Map(
                names.flatMap((n) =>
                  FILES.has(n) ? [[n, FILES.get(n)!]] : [],
                ),
              ),
          },
        },
        { provide: SourceHttp, useValue: { json } },
      ],
    }).compile();
    app = await moduleRef.init();
    pictures = app.get(PicturesService);
    await resetState(app);
    const db = getDb(app);
    const catalog = await seedCatalog(db);
    const literature = await seedLiterature(db, catalog);
    await seedBooks(db, catalog, literature);
    await db
      .update(novels)
      .set({ wikidataId: 'Q161531' })
      .where(eq(novels.slug, 'war-and-peace'));
    await db
      .update(poems)
      .set({ wikidataId: 'Q999' })
      .where(eq(poems.slug, 'the-wave'));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('gives works, artists and books a free picture, and books their work’s', async () => {
    const db = getDb(app);
    const report = await pictures.fill();
    expect(report.novel).toEqual({ missing: 1, found: 1 });
    expect(report.poem).toEqual({ missing: 1, found: 0 });
    expect(report.artist?.found).toBe(1); // Vermeer; Hokusai already had one

    const [novel] = await db
      .select({
        imageId: novels.imageId,
        url: imageUploads.originalUrl,
        license: imageUploads.license,
      })
      .from(novels)
      .innerJoin(imageUploads, eq(imageUploads.id, novels.imageId))
      .where(eq(novels.slug, 'war-and-peace'));
    expect(novel).toEqual({
      imageId: expect.any(String),
      url: 'https://upload.wikimedia.org/War_and_Peace_1869.jpg',
      license: 'pd',
    });
    const [vermeer] = await db
      .select({ url: imageUploads.originalUrl })
      .from(artistImages)
      .innerJoin(artists, eq(artists.id, artistImages.artistId))
      .innerJoin(imageUploads, eq(imageUploads.id, artistImages.imageId))
      .where(eq(artists.wikidataId, 'Q41264'));
    expect(vermeer!.url).toBe('https://upload.wikimedia.org/Vermeer.jpg');

    // The first edition takes the novel's picture; the collection keeps the cover it had.
    const covered = await db
      .select({ slug: books.slug, imageId: books.imageId })
      .from(books)
      .where(isNotNull(books.imageId))
      .orderBy(books.slug);
    expect(covered).toEqual([
      { slug: 'tolstoy-and-friends', imageId: expect.any(String) },
      { slug: 'voyna-i-mir-1869', imageId: novel!.imageId },
    ]);
    expect(covered[0]!.imageId).not.toBe(novel!.imageId);
    expect(report.book?.found).toBe(1);
  });

  it('leaves what has a picture alone on a second run', async () => {
    sparql.mockClear();
    const report = await pictures.fill({
      kinds: ['novel', 'artist'],
      limit: 5,
    });
    expect(report.novel).toEqual({ missing: 0, found: 0 });
    expect(report).not.toHaveProperty('book');
  });
});
