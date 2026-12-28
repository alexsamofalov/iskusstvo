import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { and, eq, sql } from 'drizzle-orm';
import { centuryOf, ReadingLength } from '../../src/catalog/salon/browse.js';
import { WorkKind } from '../../src/catalog/works/works.model.js';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { SalonResolver } from '../../src/catalog/salon/salon.resolver.js';
import { CoreModule } from '../../src/core.module.js';
import {
  artists,
  audioUploads,
  books,
  musicTrackArtists,
  musicTrackTranslations,
  musicTracks,
  novels,
  paintings,
  poems,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { seedCatalog } from '../helpers/catalog.js';
import { seedBooks, seedLiterature } from '../helpers/literature.js';
import { seedMusic } from '../helpers/music.js';
import { getDb, resetState } from '../helpers/services.js';

describe('Salon (Postgres)', () => {
  let app: INestApplicationContext;
  let salon: SalonResolver;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, CatalogModule],
    }).compile();
    app = await moduleRef.init();
    salon = app.get(SalonResolver);
    await resetState(app);
    const db = getDb(app);
    const catalog = await seedCatalog(db);
    const music = await seedMusic(db, catalog);
    // The calm waltz gets audio too, so a calm salon has music ready to play.
    const [audio] = await db
      .insert(audioUploads)
      .values({
        originalUrl: 'https://example.com/waltz.mp3',
        status: 'ready',
        file: 'audio/w/track.0000000b.mp3',
      })
      .returning();
    await db
      .update(musicTracks)
      .set({ audioId: audio!.id })
      .where(eq(musicTracks.id, music.tracks.waltz.id));
    const literature = await seedLiterature(db, catalog);
    await seedBooks(db, catalog, literature);
    // A salon shows enriched works only: here every work is.
    for (const table of [paintings, musicTracks, poems, novels])
      await db.update(table).set({ enrichedAt: new Date() });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('picks only works ready to show, the same ones all day', async () => {
    const day = await salon.salon('2026-12-26', null, 'en');
    // The pearl is the only painting with an image, the wave the only poem with a text,
    // the Dutch novel the only one with an epub.
    expect(day).toMatchObject({
      date: '2026-12-26',
      painting: { slug: 'girl-with-a-pearl-earring' },
      poem: { slug: 'the-wave' },
      novel: { slug: 'dutch-novel' },
    });
    expect(day.track?.slug).toBeDefined();
    expect(await salon.salon('2026-12-26', null, 'en')).toEqual(day);
  });

  it('keeps every pick in a mood', async () => {
    const calm = await salon.salon('2026-12-26', 'calm', 'en');
    expect(calm.mood).toEqual({ slug: 'calm', name: 'Calm' });
    expect(calm.painting?.slug).toBe('girl-with-a-pearl-earring');
    expect(calm.track?.slug).toBe('waltz-in-f');
    // The calm folk poem has no text, the wave isn't calm.
    expect(calm.poem).toBeNull();
    expect(calm.dialogue).toEqual([]);
    await expect(salon.salon('26.12.2026', null, 'en')).rejects.toThrow(
      'YYYY-MM-DD',
    );
  });

  it.each(['06 27 OCTOBRE 2018.mp3', 'Track 106'])(
    'leaves out music whose title is a file name: %s',
    async (title) => {
      const waltz = await getDb(app)
        .update(musicTrackTranslations)
        .set({ title })
        .where(eq(musicTrackTranslations.title, 'Waltz in F major'))
        .returning();
      expect(waltz).toHaveLength(1);
      expect((await salon.salon('2026-12-26', 'calm', 'en')).track).toBeNull();
      await getDb(app)
        .update(musicTrackTranslations)
        .set({ title: 'Waltz in F major' })
        .where(eq(musicTrackTranslations.title, title));
    },
  );

  it('pairs a painting with music in a mood they share', async () => {
    const pairing = await salon.pairsWith('girl-with-a-pearl-earring', 'en');
    expect(pairing).toMatchObject({
      mood: { slug: 'calm' },
      track: { slug: 'waltz-in-f' },
      poem: null,
    });
    expect(await salon.pairsWith('nope', 'en')).toBeNull();
  });

  it('lists music ready to play, by composer and mood', async () => {
    const all = await salon.listening(null, null, 30, 'en');
    // Only the waltz and the wave track have audio; the waltz is Tolstoy's, the wave Hokusai's.
    expect(all.total).toBe(2);
    expect(all.tracks.map((t) => t.slug).sort()).toEqual(
      ['waltz-in-f', 'wave-sound'].sort(),
    );
    expect(all.composers.map((c) => [c.artist.slug, c.tracks]).sort()).toEqual(
      [
        ['katsushika-hokusai', 1],
        ['leo-tolstoy', 1],
      ].sort(),
    );
    expect(all.moods).toEqual([
      { mood: { slug: 'calm', name: 'Calm' }, tracks: 1 },
    ]);

    const calm = await salon.listening('calm', null, 30, 'en');
    expect(calm).toMatchObject({ total: 1, tracks: [{ slug: 'waltz-in-f' }] });
    const hokusai = await salon.listening(null, 'katsushika-hokusai', 30, 'en');
    expect(hokusai.tracks.map((t) => t.slug)).toEqual(['wave-sound']);
    expect(hokusai.moods).toEqual([]);
    await expect(salon.listening(null, null, 0, 'en')).rejects.toThrow('first');
  });

  it("chooses music by its composer's country and its century", async () => {
    const all = await salon.listening(null, null, 30, 'en');
    expect(all.countries.map((c) => [c.term.slug, c.works]).sort()).toEqual([
      ['japan', 1],
      ['russia', 1],
    ]);
    expect(all.centuries).toEqual([{ century: 19, works: 2 }]);
    const russian = await salon.listening(null, null, 30, 'en', 'russia');
    expect(russian.tracks.map((t) => t.slug)).toEqual(['waltz-in-f']);
    expect(russian.composers.map((c) => c.artist.slug)).toEqual([
      'leo-tolstoy',
    ]);
    // The country list stays whole when one is chosen; centuries count within it.
    expect(russian.countries).toHaveLength(2);
    expect(russian.countries[0]!.term.slug).toBe('russia');
    expect(russian.centuries).toEqual([{ century: 19, works: 1 }]);
    expect((await salon.listening(null, null, 30, 'en', null, 18)).total).toBe(
      0,
    );
    await expect(
      salon.listening(null, null, 30, 'en', 'Not A Slug'),
    ).rejects.toThrow('country');
  });

  it('dates a work by its year, or by when its artist was 40', async () => {
    const db = getDb(app);
    const century = async (year: number | null) => {
      const rows = await db.execute<{ c: number | null }>(sql`
        SELECT ${centuryOf('track')} AS c
        FROM (SELECT ${year}::smallint AS year_from, uuidv7() AS id) w`);
      return rows.rows[0]!.c;
    };
    expect(
      await Promise.all(
        [1900, 1901, 2000, 2026, 1, -1, -100, -101].map(century),
      ),
    ).toEqual([19, 20, 20, 21, 1, -1, -1, -2]);
    expect(await century(null)).toBeNull();
    // Undated, the waltz goes by Tolstoy (1828–1910): 1868, the 19th century.
    await db
      .update(musicTracks)
      .set({ yearFrom: null, yearTo: null })
      .where(eq(musicTracks.slug, 'waltz-in-f'));
    const russian = await salon.listening(null, null, 30, 'en', 'russia', 19);
    expect(russian.total).toBe(1);
    // A few works credit two artists first: either one dates and places it.
    const [waltz] = await db
      .select()
      .from(musicTracks)
      .where(eq(musicTracks.slug, 'waltz-in-f'));
    const [hokusai] = await db
      .select()
      .from(artists)
      .where(eq(artists.slug, 'katsushika-hokusai'));
    await db
      .insert(musicTrackArtists)
      .values({ workId: waltz!.id, artistId: hokusai!.id, position: 0 });
    // Counted once, in one century.
    const both = await salon.listening(null, null, 30, 'en');
    expect(both.total).toBe(2);
    expect(both.centuries.reduce((n, c) => n + c.works, 0)).toBe(2);
    const japan = await salon.listening(null, null, 30, 'en', 'japan');
    expect(japan.total).toBe(2);
    expect(japan.countries.find((c) => c.term.slug === 'japan')?.works).toBe(2);
    await db
      .delete(musicTrackArtists)
      .where(
        and(
          eq(musicTrackArtists.workId, waltz!.id),
          eq(musicTrackArtists.artistId, hokusai!.id),
        ),
      );
    await db
      .update(musicTracks)
      .set({ yearFrom: 1849, yearTo: 1849 })
      .where(eq(musicTracks.slug, 'waltz-in-f'));
  });

  it('finds a painting to look at while a track plays', async () => {
    expect((await salon.paintingFor('waltz-in-f', 'en'))?.slug).toBe(
      'girl-with-a-pearl-earring',
    );
    expect(await salon.paintingFor('nope', 'en')).toBeNull();
  });

  it('shelves novels to read and poems with a text, a page at a time', async () => {
    const shelve = (
      kind: WorkKind,
      first = 24,
      offset = 0,
      country: string | null = null,
      century: number | null = null,
    ) => salon.shelf(kind, null, first, offset, 'en', country, century);
    // Only the Dutch novel has an epub, only the wave a text.
    expect(await shelve(WorkKind.NOVEL)).toMatchObject({
      novels: [{ slug: 'dutch-novel' }],
      poems: [],
      total: 1,
      // It has no year and no artist: in no country or century.
      countries: [],
      centuries: [],
    });
    expect(await shelve(WorkKind.POEM)).toMatchObject({
      novels: [],
      poems: [{ slug: 'the-wave' }],
      total: 1,
      countries: [{ term: { slug: 'japan' }, works: 1 }],
      centuries: [{ century: 19, works: 1 }],
    });
    expect((await shelve(WorkKind.POEM, 24, 1)).poems).toEqual([]);
    expect((await shelve(WorkKind.POEM, 24, 0, 'japan', 19)).total).toBe(1);
    expect((await shelve(WorkKind.POEM, 24, 0, 'russia')).total).toBe(0);
    const calm = await salon.shelf(
      WorkKind.POEM,
      'calm',
      24,
      0,
      'en',
      null,
      null,
    );
    expect(calm.poems).toEqual([]);
    await expect(shelve(WorkKind.POEM, 101)).rejects.toThrow('first');
    await expect(shelve(WorkKind.POEM, 24, -1)).rejects.toThrow('offset');
    await expect(shelve(WorkKind.PAINTING)).rejects.toThrow('novels or poems');
    await expect(shelve(WorkKind.POEM, 24, 0, null, 0)).rejects.toThrow(
      'century',
    );
  });

  it('chooses novels by how long they take to read', async () => {
    const db = getDb(app);
    const shelve = (length: ReadingLength | null) =>
      salon.shelf(WorkKind.NOVEL, null, 24, 0, 'en', null, null, length);
    // Its words aren't counted yet: no length holds it, but the shelf does.
    expect(await shelve(null)).toMatchObject({
      total: 1,
      lengths: Object.values(ReadingLength).map((length) => ({
        length,
        works: 0,
      })),
    });
    expect((await shelve(ReadingLength.LONGER)).total).toBe(0);
    await db
      .update(books)
      .set({ readingMinutes: 45 })
      .where(eq(books.slug, 'dutch-epub'));
    try {
      expect((await shelve(null)).lengths).toEqual([
        { length: ReadingLength.TEN_MINUTES, works: 0 },
        { length: ReadingLength.HALF_AN_HOUR, works: 0 },
        { length: ReadingLength.AN_HOUR, works: 1 },
        { length: ReadingLength.THREE_HOURS, works: 1 },
        { length: ReadingLength.LONGER, works: 0 },
      ]);
      const hour = await shelve(ReadingLength.AN_HOUR);
      expect(hour).toMatchObject({
        total: 1,
        novels: [{ slug: 'dutch-novel' }],
      });
      // The counts still offer the other lengths to switch to.
      expect(hour.lengths[2]).toEqual({
        length: ReadingLength.AN_HOUR,
        works: 1,
      });
      expect(await shelve(ReadingLength.HALF_AN_HOUR)).toMatchObject({
        total: 0,
        novels: [],
      });
      expect((await shelve(ReadingLength.LONGER)).total).toBe(0);
      // A shelf of poems has no lengths, and ignores one.
      const poems = await salon.shelf(
        WorkKind.POEM,
        null,
        24,
        0,
        'en',
        null,
        null,
        ReadingLength.TEN_MINUTES,
      );
      expect(poems).toMatchObject({ total: 1, lengths: [] });
      // The day's novel is one as long, or none.
      const day = (length: ReadingLength) =>
        salon.salon('2026-12-26', null, 'en', length);
      expect((await day(ReadingLength.AN_HOUR)).novel?.slug).toBe(
        'dutch-novel',
      );
      expect((await day(ReadingLength.TEN_MINUTES)).novel).toBeNull();
      // A book of a few minutes is a stub: it gives the novel no length.
      await db
        .update(books)
        .set({ readingMinutes: 3 })
        .where(eq(books.slug, 'dutch-epub'));
      expect((await shelve(ReadingLength.TEN_MINUTES)).total).toBe(0);
      expect((await shelve(null)).total).toBe(1);
      // A withdrawn book reads as no book: its only novel leaves the shelf.
      await db
        .update(books)
        .set({ readingMinutes: 45, withdrawnReason: 'A contents page only' })
        .where(eq(books.slug, 'dutch-epub'));
      expect((await shelve(null)).total).toBe(0);
      expect((await shelve(ReadingLength.AN_HOUR)).total).toBe(0);
    } finally {
      await db
        .update(books)
        .set({ readingMinutes: null, withdrawnReason: null })
        .where(eq(books.slug, 'dutch-epub'));
    }
  });

  it('suggests artists first, then works, as one types', async () => {
    const suggest = (kind: WorkKind, q: string, first = 10) =>
      salon.suggest(kind, q, first, 'en');
    expect(await suggest(WorkKind.PAINTING, 'ver')).toMatchObject([
      {
        type: 'ARTIST',
        slug: 'johannes-vermeer',
        name: 'Johannes Vermeer',
        works: 1,
      },
    ]);
    expect(await suggest(WorkKind.PAINTING, 'pear')).toMatchObject([
      {
        type: 'WORK',
        slug: 'girl-with-a-pearl-earring',
        name: 'Girl with a Pearl Earring',
        artistName: 'Johannes Vermeer',
      },
    ]);
    // Accents and case aside; any language of an artist's name; a near spelling.
    for (const q of ['VÉRMEER', 'Вер', 'vermer'])
      expect((await suggest(WorkKind.PAINTING, q))[0]?.slug).toBe(
        'johannes-vermeer',
      );
    // Only works ready to show: the milkmaid has no image.
    expect(await suggest(WorkKind.PAINTING, 'milk')).toEqual([]);
    // Text is text, not a pattern; nothing typed suggests nothing.
    expect(await suggest(WorkKind.PAINTING, 'a.(b')).toEqual([]);
    expect(await suggest(WorkKind.PAINTING, '  ')).toEqual([]);
    expect(await suggest(WorkKind.PAINTING, 'e', 1)).toHaveLength(1);
    await expect(suggest(WorkKind.ARTIST, 'ver')).rejects.toThrow('paintings');
    await expect(suggest(WorkKind.PAINTING, 'ver', 21)).rejects.toThrow(
      'first',
    );
  });

  it("chooses works by one artist, or by words of their or their artist's name", async () => {
    const hang = (artist: string | null, q: string | null) =>
      salon.gallery(null, null, 30, 0, 'en', null, null, artist, q);
    expect(await hang('johannes-vermeer', null)).toMatchObject({
      total: 1,
      artist: { name: 'Johannes Vermeer' },
      countries: [{ works: 1 }],
    });
    expect((await hang('leo-tolstoy', null)).total).toBe(0);
    for (const q of ['pearl', 'girl with', 'vermeer', 'вермеер'])
      expect((await hang(null, q)).total).toBe(1);
    expect(await hang(null, 'earl')).toMatchObject({ total: 0, artist: null });
    await expect(hang('Vermeer!', null)).rejects.toThrow('artist');
    expect(
      (
        await salon.shelf(
          WorkKind.POEM,
          null,
          24,
          0,
          'en',
          null,
          null,
          null,
          null,
          'wave',
        )
      ).total,
    ).toBe(1);
  });

  it('hangs the paintings ready to show, a page at a time', async () => {
    const all = await salon.gallery(null, null, 30, 0, 'en');
    // The pearl is the only painting with an image.
    expect(all).toMatchObject({
      total: 1,
      paintings: [{ slug: 'girl-with-a-pearl-earring' }],
      moods: [{ term: { slug: 'calm' }, works: 1 }],
      styles: [{ term: { slug: 'baroque' }, works: 1 }],
    });
    expect((await salon.gallery(null, null, 30, 1, 'en')).paintings).toEqual(
      [],
    );
    expect((await salon.gallery('dramatic', null, 30, 0, 'en')).total).toBe(0);
    expect((await salon.gallery(null, 'ukiyo-e', 30, 0, 'en')).total).toBe(0);
    await expect(salon.gallery(null, null, 30, -1, 'en')).rejects.toThrow(
      'offset',
    );
    await expect(salon.gallery(null, null, 0, 0, 'en')).rejects.toThrow(
      'first',
    );
  });

  it("chooses paintings by their painter's country and their century", async () => {
    const all = await salon.gallery(null, null, 30, 0, 'en');
    expect(all).toMatchObject({
      countries: [{ term: { slug: 'dutch-republic' }, works: 1 }],
      centuries: [{ century: 17, works: 1 }],
    });
    const dutch = await salon.gallery(
      null,
      null,
      30,
      0,
      'en',
      'dutch-republic',
      17,
    );
    expect(dutch.total).toBe(1);
    const japanese = await salon.gallery(null, null, 30, 0, 'en', 'japan');
    expect(japanese).toMatchObject({ total: 0, moods: [], styles: [] });
    // The chosen country stays listed even with no works left in it.
    expect(
      (await salon.gallery(null, null, 30, 0, 'en', 'japan', 17)).countries,
    ).toEqual([
      { term: expect.objectContaining({ slug: 'dutch-republic' }), works: 1 },
    ]);
    await expect(
      salon.gallery(null, null, 30, 0, 'en', null, 22),
    ).rejects.toThrow('century');
  });
});
