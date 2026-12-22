import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { AudioService } from '../../audio/audio.definition.js';
import { DRIZZLE, type Database, type DbExecutor } from '../../db/db.module.js';
import {
  IMAGE_LICENSES,
  languages,
  musicAlbums,
  musicAlbumSources,
  musicAlbumTranslations,
  musicGenres,
  musicTrackArtists,
  musicTrackGenres,
  musicTracks,
  musicTrackSources,
  musicTrackTranslations,
} from '../../db/schema/index.js';
import { ImagesService } from '../../images/images.service.js';
import type { Localized, PainterRef, SourceRecord } from '../scraped.js';
import { slugify } from '../slug.js';
import type { ScrapedAlbum, ScrapedRecording } from './recording-source.js';

/** Every scraped recording is classical music (the composers list is classical). */
export const CLASSICAL_GENRE = 'classical';

export interface RecordingIngestResult {
  trackId: string;
  created: boolean;
}

/**
 * Merges a scraped recording into the catalog; safe to repeat. A track is found again by its
 * source record, or by its mp3 (the same URL from another record); a new one gets its title,
 * the composer as its only credit, the classical genre, its album and its source records. The
 * mp3 is queued for import with its license; an album's cover too.
 */
@Injectable()
export class RecordingIngestService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(AudioService) private readonly audio: AudioService,
    private readonly images: ImagesService,
  ) {}

  async ingest(
    composer: PainterRef,
    item: ScrapedRecording,
  ): Promise<RecordingIngestResult> {
    const known = await this.trackBySource(this.db, item.record);
    if (known) return { trackId: known, created: false };
    if (!(IMAGE_LICENSES as readonly string[]).includes(item.audio.license))
      throw new Error(`Recording license "${item.audio.license}" is not free`);
    const { item: audio } = await this.audio.enqueueImport(item.audio.url, {
      rights: {
        license: item.audio.license,
        credit: item.audio.credit,
        sourcePageUrl: item.audio.pageUrl,
      },
    });
    const albumId = item.album ? await this.ensureAlbum(item.album) : null;

    return this.db.transaction(async (tx) => {
      const [sameAudio] = await tx
        .select({ id: musicTracks.id })
        .from(musicTracks)
        .where(eq(musicTracks.audioId, audio.id));
      if (sameAudio) {
        await this.writeSources(tx, sameAudio.id, [item.record]);
        return { trackId: sameAudio.id, created: false };
      }
      const trackId = await this.createTrack(tx, composer, item, {
        audioId: audio.id,
        albumId,
      });
      await this.writeTitles(tx, musicTrackTranslations, trackId, item.titles);
      await tx
        .insert(musicTrackArtists)
        .values({ workId: trackId, artistId: composer.artistId, position: 0 })
        .onConflictDoNothing();
      const [classical] = await tx
        .select({ id: musicGenres.id })
        .from(musicGenres)
        .where(eq(musicGenres.slug, CLASSICAL_GENRE));
      if (classical)
        await tx
          .insert(musicTrackGenres)
          .values({ ownerId: trackId, targetId: classical.id })
          .onConflictDoNothing();
      await this.writeSources(tx, trackId, [
        item.record,
        ...(item.sameAs ?? []),
      ]);
      return { trackId, created: true };
    });
  }

  private async trackBySource(
    db: DbExecutor,
    record: SourceRecord,
  ): Promise<string | undefined> {
    const [row] = await db
      .select({ id: musicTrackSources.ownerId })
      .from(musicTrackSources)
      .where(
        and(
          eq(musicTrackSources.source, record.source),
          eq(musicTrackSources.externalId, record.externalId),
        ),
      );
    return row?.id;
  }

  private async createTrack(
    tx: DbExecutor,
    composer: PainterRef,
    item: ScrapedRecording,
    links: { audioId: string; albumId: string | null },
  ): Promise<string> {
    const base = `${slugify(titleOf(item.titles), 'track').slice(0, 60)}-${composer.slug}`;
    const values = {
      audioId: links.audioId,
      albumId: links.albumId,
      albumPosition: links.albumId ? (item.albumPosition ?? null) : null,
    };
    for (const slug of candidateSlugs(base.slice(0, 100), item.record)) {
      const [row] = await tx
        .insert(musicTracks)
        .values({ slug, ...values })
        .onConflictDoNothing({ target: musicTracks.slug })
        .returning({ id: musicTracks.id });
      if (row) return row.id;
    }
    throw new Error(`Track slug "${base}" is taken`);
  }

  /** The album of this source record, made the first time with its titles and cover. */
  private async ensureAlbum(album: ScrapedAlbum): Promise<string> {
    const albumId = await this.db.transaction(async (tx) => {
      const [known] = await tx
        .select({ id: musicAlbumSources.ownerId })
        .from(musicAlbumSources)
        .where(
          and(
            eq(musicAlbumSources.source, album.record.source),
            eq(musicAlbumSources.externalId, album.record.externalId),
          ),
        );
      if (known) return known.id;
      const base = slugify(titleOf(album.titles), 'album').slice(0, 90);
      let id: string | undefined;
      for (const slug of candidateSlugs(base, album.record)) {
        const [row] = await tx
          .insert(musicAlbums)
          .values({
            slug,
            yearFrom: album.years?.from ?? null,
            yearTo: album.years?.to ?? null,
            yearCirca: album.years?.circa ?? false,
          })
          .onConflictDoNothing({ target: musicAlbums.slug })
          .returning({ id: musicAlbums.id });
        if ((id = row?.id)) break;
      }
      if (!id) throw new Error(`Album slug "${base}" is taken`);
      await this.writeTitles(tx, musicAlbumTranslations, id, album.titles);
      await tx.insert(musicAlbumSources).values({
        ownerId: id,
        source: album.record.source,
        externalId: album.record.externalId,
        url: album.record.url ?? null,
      });
      return id;
    });
    const cover = album.cover;
    if (
      cover &&
      (IMAGE_LICENSES as readonly string[]).includes(cover.license)
    ) {
      const { image } = await this.images.enqueueImport(cover.url, {
        rights: {
          license: cover.license,
          credit: cover.credit,
          sourcePageUrl: cover.pageUrl,
        },
      });
      await this.db
        .update(musicAlbums)
        .set({ imageId: image.id })
        .where(
          and(eq(musicAlbums.id, albumId), sql`${musicAlbums.imageId} IS NULL`),
        );
    }
    return albumId;
  }

  /** Titles in the catalog's languages; English is always one (the slug's language). */
  private async writeTitles(
    tx: DbExecutor,
    table: typeof musicTrackTranslations | typeof musicAlbumTranslations,
    ownerId: string,
    titles: Localized,
  ): Promise<void> {
    const codes = new Set(
      (
        await tx
          .select({ code: languages.code })
          .from(languages)
          .where(eq(languages.isLocale, true))
      ).map((l) => l.code),
    );
    const rows = Object.entries({ en: titleOf(titles), ...titles })
      .filter(([locale, title]) => title && codes.has(locale))
      .map(([locale, title]) => ({ ownerId, locale, title: title! }));
    if (rows.length)
      await (tx as Database)
        .insert(table as typeof musicTrackTranslations)
        .values(rows)
        .onConflictDoNothing();
  }

  private async writeSources(
    tx: DbExecutor,
    trackId: string,
    records: SourceRecord[],
  ): Promise<void> {
    await tx
      .insert(musicTrackSources)
      .values(
        records.map((r) => ({
          ownerId: trackId,
          source: r.source,
          externalId: r.externalId,
          url: r.url ?? null,
        })),
      )
      .onConflictDoNothing();
  }
}

const titleOf = (titles: Localized) =>
  titles.en ?? Object.values(titles).find(Boolean) ?? 'untitled';

/** The slug, then one made distinct by the source record, then by a random tail. */
function candidateSlugs(base: string, record: SourceRecord): string[] {
  const distinct = slugify(`${record.source}-${record.externalId}`).slice(-24);
  return [
    base,
    `${base}-${distinct}`,
    `${base}-${Math.random().toString(36).slice(2, 8)}`,
  ];
}
