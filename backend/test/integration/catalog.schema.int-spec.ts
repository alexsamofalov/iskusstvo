import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { CoreModule } from '../../src/core.module.js';
import {
  artistImages,
  audioUploads,
  musicGenres,
  musicTrackKeywords,
  musicTracks,
  bookNovels,
  books,
  novels,
  poemArtists,
  poems,
  artTypes,
  artists,
  artistStyles,
  artistTranslations,
  imageUploads,
  keywords,
  languages,
  paintingArtists,
  paintingKeywords,
  paintings,
  styleArtTypes,
  styles,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { getDb, resetState } from '../helpers/services.js';

/** The Postgres error behind a failed Drizzle query. */
async function pgError(query: Promise<unknown>) {
  const error = await query.then(
    () => undefined,
    (e: unknown) => e as { cause?: { code?: string; constraint?: string } },
  );
  return { code: error?.cause?.code, constraint: error?.cause?.constraint };
}

describe('catalog schema (Postgres)', () => {
  let app: INestApplicationContext;
  const db = () => getDb(app);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule],
    }).compile();
    app = await moduleRef.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  async function image(url = 'https://example.com/a.jpg') {
    const [row] = await db()
      .insert(imageUploads)
      .values({ originalUrl: url })
      .returning();
    return row.id;
  }

  it('ships English as the fallback language', async () => {
    const rows = await db().select().from(languages);
    expect(rows).toEqual([
      {
        code: 'en',
        names: { en: 'English', ru: 'Английский' },
        isLocale: true,
      },
    ]);
  });

  it('requires an English name on lookups', async () => {
    expect(
      await pgError(
        db()
          .insert(styles)
          .values({ slug: 'baroque', names: { ru: 'Барокко' } as never }),
      ),
    ).toEqual({ code: '23514', constraint: 'styles_names_en_check' });
  });

  it('weighs a keyword per painting: 1 by default, only from 1 to 10', async () => {
    const [christmas] = await db()
      .insert(keywords)
      .values({ slug: 'christmas', names: { en: 'Christmas' } })
      .returning();
    const [nativity, fair, other] = await db()
      .insert(paintings)
      .values([{ slug: 'nativity' }, { slug: 'village-fair' }, { slug: 'x' }])
      .returning();
    await db()
      .insert(paintingKeywords)
      .values([
        { ownerId: nativity.id, targetId: christmas.id, weight: 9 },
        { ownerId: fair.id, targetId: christmas.id },
      ]);
    const weights = await db()
      .select({ id: paintingKeywords.ownerId, weight: paintingKeywords.weight })
      .from(paintingKeywords)
      .where(eq(paintingKeywords.targetId, christmas.id));
    // The same keyword, a different weight in each painting.
    expect(weights).toEqual(
      expect.arrayContaining([
        { id: nativity.id, weight: 9 },
        { id: fair.id, weight: 1 },
      ]),
    );
    for (const weight of [0, 11]) {
      expect(
        await pgError(
          db()
            .insert(paintingKeywords)
            .values({ ownerId: other.id, targetId: christmas.id, weight }),
        ),
      ).toEqual({
        code: '23514',
        constraint: 'painting_keywords_weight_check',
      });
    }
  });

  it('links styles to art types: a style takes its links along, a used art type stays', async () => {
    const [baroque] = await db()
      .insert(styles)
      .values({ slug: 'baroque', names: { en: 'Baroque' } })
      .returning();
    const [music] = await db()
      .insert(artTypes)
      .values({ slug: 'music', names: { en: 'Music' } })
      .returning();
    await db()
      .insert(styleArtTypes)
      .values({ ownerId: baroque.id, targetId: music.id });
    expect(
      await pgError(db().delete(artTypes).where(eq(artTypes.id, music.id))),
    ).toEqual({
      code: '23503',
      constraint: 'style_art_types_art_type_id_art_types_id_fk',
    });
    await db().delete(styles).where(eq(styles.id, baroque.id));
    expect(await db().select().from(styleArtTypes)).toEqual([]);
  });

  it('checks music tracks: years in order, one track per mp3, keyword weights 1–10', async () => {
    expect(
      await pgError(
        db()
          .insert(musicTracks)
          .values({ slug: 'x', yearFrom: 1900, yearTo: 1800 }),
      ),
    ).toEqual({ code: '23514', constraint: 'music_tracks_years_check' });

    const [audio] = await db()
      .insert(audioUploads)
      .values({ originalUrl: 'https://example.com/a.mp3' })
      .returning();
    const [track] = await db()
      .insert(musicTracks)
      .values({ slug: 'a', audioId: audio.id })
      .returning();
    expect(
      await pgError(
        db().insert(musicTracks).values({ slug: 'b', audioId: audio.id }),
      ),
    ).toEqual({ code: '23505', constraint: 'music_tracks_audio_id_key' });

    const [kw] = await db()
      .insert(keywords)
      .values({ slug: 'sea', names: { en: 'Sea' } })
      .returning();
    expect(
      await pgError(
        db()
          .insert(musicTrackKeywords)
          .values({ ownerId: track.id, targetId: kw.id, weight: 11 }),
      ),
    ).toEqual({
      code: '23514',
      constraint: 'music_track_keywords_weight_check',
    });
    expect(
      await pgError(
        db()
          .insert(musicGenres)
          .values({ slug: 'jazz', names: { ru: 'Джаз' } as never }),
      ),
    ).toEqual({ code: '23514', constraint: 'music_genres_names_en_check' });
  });

  it('checks novels and poems: a known original language, years in order, unique slugs', async () => {
    expect(
      await pgError(
        db().insert(novels).values({ slug: 'x', languageCode: 'xx' }),
      ),
    ).toEqual({
      code: '23503',
      constraint: 'novels_language_code_languages_code_fk',
    });
    expect(
      await pgError(
        db().insert(poems).values({
          slug: 'x',
          languageCode: 'en',
          yearFrom: 1900,
          yearTo: 1800,
        }),
      ),
    ).toEqual({ code: '23514', constraint: 'poems_years_check' });

    const [poem] = await db()
      .insert(poems)
      .values({ slug: 'p', languageCode: 'en' })
      .returning();
    expect(
      await pgError(
        db().insert(poems).values({ slug: 'p', languageCode: 'en' }),
      ),
    ).toEqual({ code: '23505', constraint: 'poems_slug_key' });

    // Deleting a poem takes its credits along.
    const [artist] = await db()
      .insert(artists)
      .values({ slug: 'poet' })
      .returning();
    await db()
      .insert(poemArtists)
      .values({ workId: poem.id, artistId: artist.id });
    await db().delete(poems).where(eq(poems.id, poem.id));
    expect(await db().select().from(poemArtists)).toEqual([]);
  });

  it('checks books: one known language, a unique ISBN, page ranges both set and in order', async () => {
    expect(
      await pgError(
        db()
          .insert(books)
          .values({ slug: 'x', languageCode: 'xx', title: 'X' }),
      ),
    ).toEqual({
      code: '23503',
      constraint: 'books_language_code_languages_code_fk',
    });

    const [book] = await db()
      .insert(books)
      .values({ slug: 'a', languageCode: 'en', title: 'A', isbn: '978-1' })
      .returning();
    expect(
      await pgError(
        db()
          .insert(books)
          .values({ slug: 'b', languageCode: 'en', title: 'B', isbn: '978-1' }),
      ),
    ).toEqual({ code: '23505', constraint: 'books_isbn_key' });
    // Books without an ISBN don't clash.
    await db()
      .insert(books)
      .values([
        { slug: 'c', languageCode: 'en', title: 'C' },
        { slug: 'd', languageCode: 'en', title: 'D' },
      ]);

    const [novel] = await db()
      .insert(novels)
      .values({ slug: 'n', languageCode: 'en' })
      .returning();
    const entry = { bookId: book.id, workId: novel.id };
    for (const pages of [
      { pageStart: 5, pageEnd: null },
      { pageStart: 0, pageEnd: 3 },
      { pageStart: 10, pageEnd: 9 },
    ])
      expect(
        await pgError(
          db()
            .insert(bookNovels)
            .values({ ...entry, ...pages }),
        ),
      ).toEqual({
        code: '23514',
        constraint: 'book_novels_pages_check',
      });
    await db()
      .insert(bookNovels)
      .values({ ...entry, pageStart: 7, pageEnd: 7 });

    // A work in a book can't be deleted; deleting the book takes its contents along.
    expect(
      await pgError(db().delete(novels).where(eq(novels.id, novel.id))),
    ).toMatchObject({
      code: '23503',
    });
    await db().delete(books).where(eq(books.id, book.id));
    expect(await db().select().from(bookNovels)).toEqual([]);
  });

  it('refuses a death before the birth, allows unknown and BCE years', async () => {
    expect(
      await pgError(
        db()
          .insert(artists)
          .values({ slug: 'x', birthYear: 1700, deathYear: 1650 }),
      ),
    ).toEqual({ code: '23514', constraint: 'artists_years_check' });
    await db()
      .insert(artists)
      .values([
        { slug: 'unknown' },
        { slug: 'phidias', birthYear: -480, deathYear: -430 },
      ]);
  });

  it('stores a year range and refuses half or reversed ranges', async () => {
    await db()
      .insert(paintings)
      .values([
        { slug: 'wave', yearFrom: 1830, yearTo: 1832 },
        { slug: 'undated' },
      ]);
    for (const values of [
      { slug: 'half', yearFrom: 1830 },
      { slug: 'reversed', yearFrom: 1832, yearTo: 1830 },
    ]) {
      expect(await pgError(db().insert(paintings).values(values))).toEqual({
        code: '23514',
        constraint: 'paintings_years_check',
      });
    }
  });

  it('gives an image to one painting and one artist only', async () => {
    const imageId = await image();
    await db().insert(paintings).values({ slug: 'a', imageId });
    expect(
      await pgError(db().insert(paintings).values({ slug: 'b', imageId })),
    ).toEqual({ code: '23505', constraint: 'paintings_image_id_key' });

    const [one, two] = await db()
      .insert(artists)
      .values([{ slug: 'one' }, { slug: 'two' }])
      .returning();
    const portrait = await image('https://example.com/portrait.jpg');
    await db()
      .insert(artistImages)
      .values({ artistId: one.id, imageId: portrait });
    expect(
      await pgError(
        db()
          .insert(artistImages)
          .values({ artistId: two.id, imageId: portrait }),
      ),
    ).toEqual({ code: '23505', constraint: 'artist_images_image_id_key' });
  });

  it('only accepts translations in known languages', async () => {
    const [artist] = await db()
      .insert(artists)
      .values({ slug: 'vermeer' })
      .returning();
    expect(
      (
        await pgError(
          db()
            .insert(artistTranslations)
            .values({ ownerId: artist.id, locale: 'xx', name: 'X' }),
        )
      ).code,
    ).toBe('23503');
  });

  it('deletes an artist with its links, but not a style still in use', async () => {
    const [artist] = await db()
      .insert(artists)
      .values({ slug: 'vermeer' })
      .returning();
    const [style] = await db()
      .insert(styles)
      .values({ slug: 'baroque', names: { en: 'Baroque' } })
      .returning();
    const [painting] = await db()
      .insert(paintings)
      .values({ slug: 'pearl' })
      .returning();
    await db()
      .insert(artistStyles)
      .values({ ownerId: artist.id, targetId: style.id });
    await db()
      .insert(artistTranslations)
      .values({ ownerId: artist.id, locale: 'en', name: 'Johannes Vermeer' });
    await db()
      .insert(paintingArtists)
      .values({ workId: painting.id, artistId: artist.id });

    expect(
      (await pgError(db().delete(styles).where(eq(styles.id, style.id)))).code,
    ).toBe('23503');

    await db().delete(artists).where(eq(artists.id, artist.id));
    expect(await db().select().from(artistStyles)).toEqual([]);
    expect(await db().select().from(artistTranslations)).toEqual([]);
    expect(await db().select().from(paintingArtists)).toEqual([]);
    expect(await db().select().from(paintings)).toHaveLength(1); // the painting stays
  });
});
