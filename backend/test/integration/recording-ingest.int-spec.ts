import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { asc, eq } from 'drizzle-orm';
import { AudioModule } from '../../src/audio/audio.module.js';
import { CoreModule } from '../../src/core.module.js';
import {
  audioUploads,
  imageUploads,
  musicAlbums,
  musicAlbumTranslations,
  musicGenres,
  musicTrackArtists,
  musicTrackGenres,
  musicTracks,
  musicTrackSources,
  musicTrackTranslations,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { RecordingIngestService } from '../../src/scraping/recordings/recording-ingest.service.js';
import type {
  ScrapedAlbum,
  ScrapedRecording,
} from '../../src/scraping/recordings/recording-source.js';
import type { PainterRef } from '../../src/scraping/scraped.js';
import { seedCatalog } from '../helpers/catalog.js';
import { getDb, resetState } from '../helpers/services.js';

const recording = (
  id: string,
  extra: Partial<ScrapedRecording> = {},
): ScrapedRecording => ({
  record: {
    source: 'commons',
    externalId: `${id}.ogg`,
    url: `https://commons.wikimedia.org/wiki/File:${id}.ogg`,
  },
  titles: { en: `Waltz ${id}` },
  audio: {
    url: `https://upload.wikimedia.org/transcoded/${id}.ogg.mp3`,
    license: 'pd',
    credit: 'Musopen',
    pageUrl: `https://commons.wikimedia.org/wiki/File:${id}.ogg`,
  },
  ...extra,
});

describe('RecordingIngestService (Postgres)', () => {
  let app: INestApplicationContext;
  let ingest: RecordingIngestService;
  let composer: PainterRef;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, AudioModule],
      providers: [RecordingIngestService],
    }).compile();
    app = await moduleRef.init();
    ingest = app.get(RecordingIngestService);
    await resetState(app);
    const catalog = await seedCatalog(getDb(app));
    await getDb(app)
      .insert(musicGenres)
      .values({ slug: 'classical', names: { en: 'Classical' } });
    composer = {
      artistId: catalog.artists.tolstoy.id,
      slug: 'leo-tolstoy',
      wikidataId: null,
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

  it('creates a track: title, composer, classical, source, and its mp3 queued with its license', async () => {
    const { trackId, created } = await ingest.ingest(composer, recording('a'));
    expect(created).toBe(true);
    const [track] = await db()
      .select()
      .from(musicTracks)
      .where(eq(musicTracks.id, trackId));
    expect(track).toMatchObject({ slug: 'waltz-a-leo-tolstoy', albumId: null });
    const [audio] = await db()
      .select()
      .from(audioUploads)
      .where(eq(audioUploads.id, track!.audioId!));
    expect(audio).toMatchObject({
      originalUrl: 'https://upload.wikimedia.org/transcoded/a.ogg.mp3',
      status: 'pending',
      license: 'pd',
      credit: 'Musopen',
      sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:a.ogg',
    });
    expect(
      await db()
        .select({ title: musicTrackTranslations.title })
        .from(musicTrackTranslations)
        .where(eq(musicTrackTranslations.ownerId, trackId)),
    ).toEqual([{ title: 'Waltz a' }]);
    expect(
      await db()
        .select({ artistId: musicTrackArtists.artistId })
        .from(musicTrackArtists)
        .where(eq(musicTrackArtists.workId, trackId)),
    ).toEqual([{ artistId: composer.artistId }]);
    expect(
      await db()
        .select()
        .from(musicTrackGenres)
        .where(eq(musicTrackGenres.ownerId, trackId)),
    ).toHaveLength(1);
    expect(
      await db()
        .select({ source: musicTrackSources.source })
        .from(musicTrackSources)
        .where(eq(musicTrackSources.ownerId, trackId)),
    ).toEqual([{ source: 'commons' }]);
  });

  it('is safe to repeat, and the same mp3 from another record is the same track', async () => {
    const first = await ingest.ingest(composer, recording('b'));
    const again = await ingest.ingest(composer, recording('b'));
    expect(again).toEqual({ trackId: first.trackId, created: false });
    const other = await ingest.ingest(
      composer,
      recording('b', {
        record: { source: 'archive', externalId: 'item/b.mp3' },
      }),
    );
    expect(other).toEqual({ trackId: first.trackId, created: false });
    const sources = await db()
      .select({ source: musicTrackSources.source })
      .from(musicTrackSources)
      .where(eq(musicTrackSources.ownerId, first.trackId))
      .orderBy(asc(musicTrackSources.source));
    expect(sources).toEqual([{ source: 'archive' }, { source: 'commons' }]);
  });

  it('makes an album once, with its title, years and cover, and places the tracks on it', async () => {
    const album: ScrapedAlbum = {
      record: {
        source: 'archive',
        externalId: 'musopen-chopin',
        url: 'https://archive.org/details/musopen-chopin',
      },
      titles: { en: 'The Complete Chopin Collection' },
      years: { from: 2012, to: 2012 },
      cover: {
        url: 'https://archive.org/download/musopen-chopin/cover.jpg',
        license: 'cc0',
      },
    };
    const one = await ingest.ingest(
      composer,
      recording('c1', { album, albumPosition: 1 }),
    );
    const two = await ingest.ingest(
      composer,
      recording('c2', { album, albumPosition: 2 }),
    );
    const tracks = await db()
      .select({
        id: musicTracks.id,
        albumId: musicTracks.albumId,
        position: musicTracks.albumPosition,
      })
      .from(musicTracks)
      .where(eq(musicTracks.albumId, (await albumId())!))
      .orderBy(asc(musicTracks.albumPosition));
    expect(tracks.map((t) => [t.id, t.position])).toEqual([
      [one.trackId, 1],
      [two.trackId, 2],
    ]);
    const [row] = await db().select().from(musicAlbums);
    expect(row).toMatchObject({
      slug: 'the-complete-chopin-collection',
      yearFrom: 2012,
    });
    const [cover] = await db()
      .select()
      .from(imageUploads)
      .where(eq(imageUploads.id, row!.imageId!));
    expect(cover).toMatchObject({ license: 'cc0' });
    expect(
      await db()
        .select({ title: musicAlbumTranslations.title })
        .from(musicAlbumTranslations),
    ).toEqual([{ title: 'The Complete Chopin Collection' }]);

    async function albumId() {
      const [a] = await db().select({ id: musicAlbums.id }).from(musicAlbums);
      return a?.id;
    }
  });

  it('gives a second recording with the same title its own slug', async () => {
    const { trackId } = await ingest.ingest(
      composer,
      recording('d', { titles: { en: 'Waltz a' } }),
    );
    const [track] = await db()
      .select({ slug: musicTracks.slug })
      .from(musicTracks)
      .where(eq(musicTracks.id, trackId));
    expect(track!.slug).toBe('waltz-a-leo-tolstoy-commons-d-ogg');
  });

  it('refuses a recording that is not free', async () => {
    await expect(
      ingest.ingest(
        composer,
        recording('e', {
          audio: { url: 'https://x.org/e.mp3', license: 'by' as 'pd' },
        }),
      ),
    ).rejects.toThrow('not free');
  });
});
