import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { CatalogModule } from '../../src/catalog/catalog.module.js';
import { SalonResolver } from '../../src/catalog/salon/salon.resolver.js';
import { CoreModule } from '../../src/core.module.js';
import {
  audioUploads,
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
    expect(all.moods).toEqual([{ mood: { slug: 'calm', name: 'Calm' }, tracks: 1 }]);

    const calm = await salon.listening('calm', null, 30, 'en');
    expect(calm).toMatchObject({ total: 1, tracks: [{ slug: 'waltz-in-f' }] });
    const hokusai = await salon.listening(null, 'katsushika-hokusai', 30, 'en');
    expect(hokusai.tracks.map((t) => t.slug)).toEqual(['wave-sound']);
    expect(hokusai.moods).toEqual([]);
    await expect(salon.listening(null, null, 0, 'en')).rejects.toThrow('first');
  });

  it('finds a painting to look at while a track plays', async () => {
    expect((await salon.paintingFor('waltz-in-f', 'en'))?.slug).toBe(
      'girl-with-a-pearl-earring',
    );
    expect(await salon.paintingFor('nope', 'en')).toBeNull();
  });

  it('shelves novels to read and poems with a text', async () => {
    const shelf = await salon.library(null, 24, 'en');
    // Only the Dutch novel has an epub, only the wave a text.
    expect(shelf).toMatchObject({
      novels: [{ slug: 'dutch-novel' }],
      poems: [{ slug: 'the-wave' }],
      novelTotal: 1,
      poemTotal: 1,
    });
    const calm = await salon.library('calm', 24, 'en');
    expect(calm.poems).toEqual([]);
    await expect(salon.library(null, 101, 'en')).rejects.toThrow('first');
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
    expect((await salon.gallery(null, null, 30, 1, 'en')).paintings).toEqual([]);
    expect((await salon.gallery('dramatic', null, 30, 0, 'en')).total).toBe(0);
    expect((await salon.gallery(null, 'ukiyo-e', 30, 0, 'en')).total).toBe(0);
    await expect(salon.gallery(null, null, 30, -1, 'en')).rejects.toThrow('offset');
    await expect(salon.gallery(null, null, 0, 0, 'en')).rejects.toThrow('first');
  });
});
