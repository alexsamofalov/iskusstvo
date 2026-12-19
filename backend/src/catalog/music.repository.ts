import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  lt,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias, type PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  artists,
  audioUploads,
  keywords,
  languages,
  musicGenres,
  musicTrackArtists,
  musicTrackKeywords,
  musicTrackLanguages,
  musicTracks,
  musicTrackTranslations,
  type AudioUpload,
  type MusicTrack,
} from '../db/schema/index.js';
import {
  FALLBACK_LOCALE,
  groupBy,
  strip,
  termLink,
  type CatalogLanguage,
  type ListArgs,
  type Page,
  type Term,
  type TermLink,
  type WeightedTerm,
} from './catalog.repository.js';

export interface LocalizedTrack extends MusicTrack {
  title: string;
  description: string | null;
  lyrics: string | null;
}

export interface TrackFilter {
  /** Artist slug. */
  artist?: string;
  style?: string;
  genre?: string;
  keyword?: string;
  /** ISO 639-1 code: tracks sung in this language. */
  language?: string;
  /** Tracks whose year range overlaps [yearFrom, yearTo]; either end may be open. */
  yearFrom?: number;
  yearTo?: number;
}

/**
 * Read side of music tracks, built like the paintings part of CatalogRepository: localized
 * titles and texts with the English fallback, id paging, and batched *By* methods.
 */
@Injectable()
export class MusicRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** `extra`: columns of a table joined later (the owner id of a batched query). */
  private selectTracks<
    E extends Record<string, PgColumn> = Record<never, never>,
  >(locale: string, extra = {} as E) {
    const t = alias(musicTrackTranslations, 't');
    const en = alias(musicTrackTranslations, 'en');
    return this.db
      .select({
        ...extra,
        ...getTableColumns(musicTracks),
        title: sql<string>`coalesce(${t.title}, ${en.title}, ${musicTracks.slug})`,
        description: sql<
          string | null
        >`coalesce(${t.description}, ${en.description})`,
        lyrics: sql<string | null>`coalesce(${t.lyrics}, ${en.lyrics})`,
      })
      .from(musicTracks)
      .leftJoin(t, and(eq(t.ownerId, musicTracks.id), eq(t.locale, locale)))
      .leftJoin(
        en,
        and(eq(en.ownerId, musicTracks.id), eq(en.locale, FALLBACK_LOCALE)),
      )
      .$dynamic();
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

  async listTracks({
    first,
    after,
    filter = {},
    locale,
  }: ListArgs<TrackFilter>): Promise<Page<LocalizedTrack>> {
    const linked = (kind: TermLink, slug: string | undefined) => {
      if (slug === undefined) return undefined;
      const { link, lookup } = termLink(kind);
      return inArray(
        musicTracks.id,
        this.db
          .select({ id: link.ownerId })
          .from(link)
          .innerJoin(lookup, eq(lookup.id, link.targetId))
          .where(eq(lookup.slug, slug)),
      );
    };
    const conditions: (SQL | undefined)[] = [
      after ? lt(musicTracks.id, after) : undefined,
      linked('musicTrackStyles', filter.style),
      linked('musicTrackGenres', filter.genre),
      filter.keyword === undefined
        ? undefined
        : inArray(
            musicTracks.id,
            this.db
              .select({ id: musicTrackKeywords.ownerId })
              .from(musicTrackKeywords)
              .innerJoin(keywords, eq(keywords.id, musicTrackKeywords.targetId))
              .where(eq(keywords.slug, filter.keyword)),
          ),
      filter.language === undefined
        ? undefined
        : inArray(
            musicTracks.id,
            this.db
              .select({ id: musicTrackLanguages.trackId })
              .from(musicTrackLanguages)
              .where(eq(musicTrackLanguages.languageCode, filter.language)),
          ),
      filter.artist === undefined
        ? undefined
        : inArray(
            musicTracks.id,
            this.db
              .select({ id: musicTrackArtists.workId })
              .from(musicTrackArtists)
              .innerJoin(artists, eq(artists.id, musicTrackArtists.artistId))
              .where(eq(artists.slug, filter.artist)),
          ),
      // Ranges overlap when each starts before the other ends; undated tracks drop out.
      filter.yearFrom === undefined
        ? undefined
        : gte(musicTracks.yearTo, filter.yearFrom),
      filter.yearTo === undefined
        ? undefined
        : lte(musicTracks.yearFrom, filter.yearTo),
    ];
    const rows = await this.selectTracks(locale)
      .where(and(...conditions))
      .orderBy(desc(musicTracks.id))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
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

  /** The keywords of each track: heaviest in that track first, then by English name. */
  async keywordsByTrack(
    trackIds: readonly string[],
  ): Promise<Map<string, WeightedTerm[]>> {
    const rows = await this.db
      .select({
        trackId: musicTrackKeywords.ownerId,
        slug: keywords.slug,
        names: keywords.names,
        weight: musicTrackKeywords.weight,
      })
      .from(musicTrackKeywords)
      .innerJoin(keywords, eq(keywords.id, musicTrackKeywords.targetId))
      .where(inArray(musicTrackKeywords.ownerId, [...trackIds]))
      .orderBy(desc(musicTrackKeywords.weight), sql`${keywords.names}->>'en'`);
    return groupBy(trackIds, rows, (row) => row.trackId, strip('trackId'));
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

  async audiosById(ids: readonly string[]): Promise<Map<string, AudioUpload>> {
    const rows = await this.db
      .select()
      .from(audioUploads)
      .where(inArray(audioUploads.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Every music genre, by English name. */
  async listMusicGenres(): Promise<Term[]> {
    return this.db
      .select({ slug: musicGenres.slug, names: musicGenres.names })
      .from(musicGenres)
      .orderBy(sql`${musicGenres.names}->>'en'`);
  }
}
