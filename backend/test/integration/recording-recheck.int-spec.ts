import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import { AudioModule } from '../../src/audio/audio.module.js';
import { CoreModule } from '../../src/core.module.js';
import {
  artists,
  artistTranslations,
  audioUploads,
  musicAlbums,
  musicAlbumSources,
  musicTrackArtists,
  musicTracks,
} from '../../src/db/schema/index.js';
import { ImagesModule } from '../../src/images/images.module.js';
import { PaintersRepository } from '../../src/scraping/painters.repository.js';
import { RecordingRecheckService } from '../../src/scraping/recordings/recording-recheck.service.js';
import { ArchiveSource } from '../../src/scraping/recordings/sources/archive.source.js';
import { getDb, resetState } from '../helpers/services.js';

/** What the Archive says of each item now. */
const ITEMS: Record<string, string | undefined> = {
  goldberg: 'J.S. Bach: Goldberg Variations | Wanda Landowska',
  sermon: 'OSLC Sermon Pastor Weber Aug 07 2011',
  oberon: 'Oberon: Ouvertüre (Weber) | 78rpm',
  gone: undefined,
};

describe('RecordingRecheckService (Postgres)', () => {
  let app: INestApplicationContext;
  let recheck: RecordingRecheckService;
  const ids: Record<string, string> = {};
  const db = () => getDb(app);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CoreModule, ImagesModule, AudioModule], // resetState drains the image queue too
      providers: [
        RecordingRecheckService,
        PaintersRepository,
        {
          provide: ArchiveSource,
          useValue: { itemText: async (id: string) => ITEMS[id] },
        },
      ],
    }).compile();
    app = await moduleRef.init();
    recheck = app.get(RecordingRecheckService);
    await resetState(app);

    for (const [slug, name, rank] of [
      ['johann-sebastian-bach', 'Johann Sebastian Bach', 3],
      ['johann-christian-bach', 'Johann Christian Bach', 65],
      ['carl-maria-von-weber', 'Carl Maria von Weber', 40],
    ] as const) {
      const [a] = await db()
        .insert(artists)
        .values({ slug, composerRank: rank })
        .returning();
      ids[slug] = a!.id;
      await db()
        .insert(artistTranslations)
        .values({ ownerId: a!.id, locale: 'en', name });
    }
    // Each album: one track credited to the composer the old search gave it to.
    for (const [identifier, composer] of [
      ['goldberg', 'johann-christian-bach'],
      ['sermon', 'carl-maria-von-weber'],
      ['oberon', 'carl-maria-von-weber'],
      ['gone', 'carl-maria-von-weber'],
    ] as const) {
      const [album] = await db()
        .insert(musicAlbums)
        .values({ slug: identifier })
        .returning();
      await db().insert(musicAlbumSources).values({
        ownerId: album!.id,
        source: 'archive',
        externalId: identifier,
      });
      const [audio] = await db()
        .insert(audioUploads)
        .values({
          originalUrl: `https://archive.org/download/${identifier}/1.mp3`,
          status: 'ready',
          file: `audio/${identifier}/track.abc.mp3`,
        })
        .returning();
      const [track] = await db()
        .insert(musicTracks)
        .values({
          slug: `${identifier}-${composer}`,
          albumId: album!.id,
          albumPosition: 1,
          audioId: audio!.id,
        })
        .returning();
      await db()
        .insert(musicTrackArtists)
        .values({ workId: track!.id, artistId: ids[composer]! });
      ids[identifier] = track!.id;
      ids[`${identifier}-audio`] = audio!.id;
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  it('reports without changing anything', async () => {
    const report = await recheck.recheckArchive();
    expect(report).toEqual({
      checked: 3,
      kept: 1,
      recredited: [
        {
          album: 'goldberg',
          from: 'johann-christian-bach',
          to: 'johann-sebastian-bach',
        },
      ],
      removed: [
        { album: 'sermon', composer: 'carl-maria-von-weber', tracks: 1 },
      ],
      unreachable: ['gone'],
    });
    expect(await db().select().from(musicTracks)).toHaveLength(4);
  });

  it('with apply, credits the namesake and deletes the rest with its mp3', async () => {
    await recheck.recheckArchive({ apply: true });
    const [credit] = await db()
      .select()
      .from(musicTrackArtists)
      .where(eq(musicTrackArtists.workId, ids.goldberg!));
    expect(credit!.artistId).toBe(ids['johann-sebastian-bach']);
    const [goldberg] = await db()
      .select()
      .from(musicTracks)
      .where(eq(musicTracks.id, ids.goldberg!));
    expect(goldberg!.slug).toBe('goldberg-johann-sebastian-bach');

    const tracks = await db().select({ id: musicTracks.id }).from(musicTracks);
    expect(tracks.map((t) => t.id).sort()).toEqual(
      [ids.goldberg, ids.oberon, ids.gone].sort(),
    );
    expect(
      await db()
        .select()
        .from(audioUploads)
        .where(inArray(audioUploads.id, [ids['sermon-audio']!])),
    ).toEqual([]);
    const albums = await db()
      .select({ slug: musicAlbums.slug })
      .from(musicAlbums);
    expect(albums.map((a) => a.slug).sort()).toEqual([
      'goldberg',
      'gone',
      'oberon',
    ]);
  });
});
