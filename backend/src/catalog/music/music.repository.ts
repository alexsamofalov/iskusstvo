import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  languages,
  musicAlbums,
  musicAlbumTranslations,
  musicGenres,
  musicTrackArtists,
  musicTrackLanguages,
  musicTracks,
  musicTrackTranslations,
  type MusicAlbum,
  type MusicTrack,
} from '../../db/schema/index.js';
import type {
  CatalogLanguage,
  ListArgs,
  Page,
  Term,
} from '../shared/catalog.types.js';
import { MOODS } from '../shared/links.js';
import {
  creditedTo,
  groupBy,
  hasKeyword,
  linkedTo,
  localizedSelect,
  pageOf,
  strip,
  yearsOverlap,
} from '../shared/query-helpers.js';

export interface LocalizedTrack extends MusicTrack {
  title: string;
  description: string | null;
  lyrics: string | null;
}

export interface LocalizedAlbum extends MusicAlbum {
  title: string;
  description: string | null;
}

export interface TrackFilter {
  /** Artist slug. */
  artist?: string;
  /** Album slug. */
  album?: string;
  style?: string;
  genre?: string;
  keyword?: string;
  /** Mood slug. */
  mood?: string;
  /** ISO 639-1 code: tracks sung in this language. */
  language?: string;
  /** Tracks whose year range overlaps [yearFrom, yearTo]; either end may be open. */
  yearFrom?: number;
  yearTo?: number;
}

/**
 * Read side of music tracks, built like ArtistsRepository and PaintingsRepository: localized
 * titles and texts with the English fallback, id paging, and batched *By* methods. Keywords
 * and credits come from LookupsRepository.keywordsBy and ArtistsRepository.artistsByWork.
 */
@Injectable()
export class MusicRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** `extra`: columns of a table joined later (the owner id of a batched query). */
  private selectTracks<E extends Record<string, PgColumn>>(
    locale: string,
    extra = {} as E,
  ) {
    return localizedSelect(
      this.db,
      musicTracks,
      musicTrackTranslations,
      locale,
      (l) => ({
        ...extra,
        title: l.label('title'),
        description: l.text('description'),
        lyrics: l.text('lyrics'),
      }),
    );
  }

  private selectAlbums<E extends Record<string, PgColumn>>(
    locale: string,
    extra = {} as E,
  ) {
    return localizedSelect(
      this.db,
      musicAlbums,
      musicAlbumTranslations,
      locale,
      (l) => ({
        ...extra,
        title: l.label('title'),
        description: l.text('description'),
      }),
    );
  }

  async findTrackBySlug(
    slug: string,
    locale: string,
  ): Promise<LocalizedTrack | undefined> {
    const [row] = await this.selectTracks(locale).where(
      eq(musicTracks.slug, slug),
    );
    return row;
  }

  async tracksById(
    ids: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedTrack>> {
    const rows = await this.selectTracks(locale).where(
      inArray(musicTracks.id, [...ids]),
    );
    return new Map(rows.map((row) => [row.id, row]));
  }

  async listTracks({
    first,
    after,
    filter = {},
    locale,
  }: ListArgs<TrackFilter>): Promise<Page<LocalizedTrack>> {
    const rows = await this.selectTracks(locale)
      .where(
        and(
          after ? lt(musicTracks.id, after) : undefined,
          linkedTo(this.db, musicTracks.id, 'musicTrackStyles', filter.style),
          linkedTo(this.db, musicTracks.id, 'musicTrackGenres', filter.genre),
          hasKeyword(this.db, musicTracks.id, 'musicTrack', filter.keyword),
          linkedTo(this.db, musicTracks.id, MOODS.musicTrack, filter.mood),
          filter.language === undefined
            ? undefined
            : inArray(
                musicTracks.id,
                this.db
                  .select({ id: musicTrackLanguages.trackId })
                  .from(musicTrackLanguages)
                  .where(eq(musicTrackLanguages.languageCode, filter.language)),
              ),
          creditedTo(this.db, musicTracks.id, 'musicTrack', filter.artist),
          filter.album === undefined
            ? undefined
            : inArray(
                musicTracks.albumId,
                this.db
                  .select({ id: musicAlbums.id })
                  .from(musicAlbums)
                  .where(eq(musicAlbums.slug, filter.album)),
              ),
          yearsOverlap(musicTracks, filter.yearFrom, filter.yearTo),
        ),
      )
      .orderBy(desc(musicTracks.id))
      .limit(first + 1);
    return pageOf(rows, first);
  }

  /** Each artist's tracks, earliest first (undated last). */
  async tracksByArtist(
    artistIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedTrack[]>> {
    const rows = await this.selectTracks(locale, {
      artistId: musicTrackArtists.artistId,
    })
      .innerJoin(
        musicTrackArtists,
        eq(musicTrackArtists.workId, musicTracks.id),
      )
      .where(inArray(musicTrackArtists.artistId, [...artistIds]))
      .orderBy(
        sql`${musicTracks.yearFrom} ASC NULLS LAST`,
        asc(musicTracks.id),
      );
    return groupBy(artistIds, rows, (row) => row.artistId, strip('artistId'));
  }

  /** Each album's tracks, in album order. */
  async tracksByAlbum(
    albumIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedTrack[]>> {
    const rows = await this.selectTracks(locale)
      .where(inArray(musicTracks.albumId, [...albumIds]))
      .orderBy(
        sql`${musicTracks.albumPosition} ASC NULLS LAST`,
        asc(musicTracks.id),
      );
    return groupBy(
      albumIds,
      rows,
      (row) => row.albumId ?? '',
      (row) => row,
    );
  }

  async findAlbumBySlug(
    slug: string,
    locale: string,
  ): Promise<LocalizedAlbum | undefined> {
    const [row] = await this.selectAlbums(locale).where(
      eq(musicAlbums.slug, slug),
    );
    return row;
  }

  async listAlbums({
    first,
    after,
    locale,
  }: ListArgs<object>): Promise<Page<LocalizedAlbum>> {
    const rows = await this.selectAlbums(locale)
      .where(after ? lt(musicAlbums.id, after) : undefined)
      .orderBy(desc(musicAlbums.id))
      .limit(first + 1);
    return pageOf(rows, first);
  }

  async albumsById(
    ids: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedAlbum>> {
    const rows = await this.selectAlbums(locale).where(
      inArray(musicAlbums.id, [...ids]),
    );
    return new Map(rows.map((row) => [row.id, row]));
  }

  async languagesByTrack(
    trackIds: readonly string[],
  ): Promise<Map<string, CatalogLanguage[]>> {
    const rows = await this.db
      .select({
        trackId: musicTrackLanguages.trackId,
        code: languages.code,
        names: languages.names,
      })
      .from(musicTrackLanguages)
      .innerJoin(
        languages,
        eq(languages.code, musicTrackLanguages.languageCode),
      )
      .where(inArray(musicTrackLanguages.trackId, [...trackIds]))
      .orderBy(asc(languages.code));
    return groupBy(trackIds, rows, (row) => row.trackId, strip('trackId'));
  }

  /** Every music genre, by English name. */
  async listMusicGenres(): Promise<Term[]> {
    return this.db
      .select({ slug: musicGenres.slug, names: musicGenres.names })
      .from(musicGenres)
      .orderBy(sql`${musicGenres.names}->>'en'`);
  }
}
