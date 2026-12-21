import { eq, inArray } from 'drizzle-orm';
import type { Database } from '../../src/db/db.module.js';
import {
  audioUploads,
  keywords,
  musicAlbums,
  musicAlbumTranslations,
  musicGenres,
  musicTrackArtists,
  musicTrackGenres,
  musicTrackKeywords,
  musicTrackLanguages,
  musicTracks,
  musicTrackMoods,
  musicTrackStyles,
  musicTrackTranslations,
  styles,
} from '../../src/db/schema/index.js';
import type { seedCatalog } from './catalog.js';

/**
 * Music on top of seedCatalog, in creation order (ids are time-ordered):
 * - Tolstoy's Waltz in F (1849, en + ru, classical; keywords sea 1 and waves 3);
 * - a folk song (undated, ru only, folk, sung in Russian, with lyrics, no artist);
 * - a Hokusai + Tolstoy piece (1830–1832, no translation, Ukiyo-e, credited Hokusai first),
 *   with a ready mp3 and the pearl image as its cover;
 * - an album, "At Yasnaya Polyana" (1849, en only, the pearl image as cover): the folk song
 *   first, then the waltz.
 */
export async function seedMusic(
  db: Database,
  catalog: Awaited<ReturnType<typeof seedCatalog>>,
) {
  const { tolstoy, hokusai } = catalog.artists;
  const [classical, folk] = await db
    .insert(musicGenres)
    .values([
      {
        slug: 'classical',
        names: { en: 'Classical', ru: 'Классическая музыка' },
      },
      { slug: 'folk', names: { en: 'Folk' } },
    ])
    .returning();
  const [ukiyoE] = await db
    .select()
    .from(styles)
    .where(eq(styles.slug, 'ukiyo-e'));
  const kw = await db
    .select()
    .from(keywords)
    .where(inArray(keywords.slug, ['sea', 'waves']));
  const sea = kw.find((k) => k.slug === 'sea')!;
  const waves = kw.find((k) => k.slug === 'waves')!;
  const [audio] = await db
    .insert(audioUploads)
    .values({
      originalUrl: 'https://example.com/wave.mp3',
      status: 'ready',
      file: 'audio/x/track.0000000a.mp3',
      durationMs: 61_000,
      bitrate: 128_000,
      sampleRate: 44_100,
      channels: 2,
      sizeBytes: 976_000,
    })
    .returning();

  const [album] = await db
    .insert(musicAlbums)
    .values({
      slug: 'at-yasnaya-polyana',
      yearFrom: 1849,
      yearTo: 1849,
      imageId: catalog.images.pearlImage.id,
    })
    .returning();
  await db
    .insert(musicAlbumTranslations)
    .values([{ ownerId: album.id, locale: 'en', title: 'At Yasnaya Polyana' }]);

  const insertTrack = async (
    slug: string,
    years: [number, number] | null,
    extra: {
      audioId?: string;
      imageId?: string;
      albumId?: string;
      albumPosition?: number;
    } = {},
  ) =>
    (
      await db
        .insert(musicTracks)
        .values({
          slug,
          yearFrom: years?.[0] ?? null,
          yearTo: years?.[1] ?? null,
          ...extra,
        })
        .returning()
    )[0];
  const waltz = await insertTrack('waltz-in-f', [1849, 1849], {
    albumId: album.id,
    albumPosition: 2,
  });
  const song = await insertTrack('volga-boatmen', null, {
    albumId: album.id,
    albumPosition: 1,
  });
  const waveTrack = await insertTrack('wave-sound', [1830, 1832], {
    audioId: audio.id,
    imageId: catalog.images.pearlImage.id,
  });

  await db.insert(musicTrackTranslations).values([
    { ownerId: waltz.id, locale: 'en', title: 'Waltz in F major' },
    {
      ownerId: waltz.id,
      locale: 'ru',
      title: 'Вальс фа мажор',
      description: 'Единственное сохранившееся сочинение Толстого.',
    },
    {
      ownerId: song.id,
      locale: 'ru',
      title: 'Эй, ухнем',
      lyrics: 'Эй, ухнем! Эй, ухнем! Ещё разик, ещё да раз!',
    },
  ]);
  await db.insert(musicTrackArtists).values([
    { workId: waltz.id, artistId: tolstoy.id },
    { workId: waveTrack.id, artistId: tolstoy.id, position: 1 },
    { workId: waveTrack.id, artistId: hokusai.id, position: 0 },
  ]);
  await db.insert(musicTrackGenres).values([
    { ownerId: waltz.id, targetId: classical.id },
    { ownerId: song.id, targetId: folk.id },
  ]);
  await db
    .insert(musicTrackStyles)
    .values([{ ownerId: waveTrack.id, targetId: ukiyoE.id }]);
  await db.insert(musicTrackKeywords).values([
    { ownerId: waltz.id, targetId: sea.id, weight: 1 },
    { ownerId: waltz.id, targetId: waves.id, weight: 3 },
  ]);
  await db
    .insert(musicTrackMoods)
    .values([{ ownerId: waltz.id, targetId: catalog.moods.calm.id }]);
  await db
    .insert(musicTrackLanguages)
    .values([{ trackId: song.id, languageCode: 'ru' }]);

  return { tracks: { waltz, song, waveTrack }, audio, album };
}
