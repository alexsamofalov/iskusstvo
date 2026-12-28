import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  artistImages,
  artistLanguages,
  artistRelations,
  artists,
  artistTranslations,
  imageUploads,
  languages,
  type Artist,
  type ArtistRelation,
  type ImageUpload,
} from '../../db/schema/index.js';
import type {
  CatalogLanguage,
  ListArgs,
  Page,
} from '../shared/catalog.types.js';
import { creditsOf, type WorkKind } from '../shared/links.js';
import {
  groupBy,
  linkedTo,
  localizedSelect,
  pageOf,
  strip,
} from '../shared/query-helpers.js';

/** An artist with its name and biography in the requested locale (or the fallback). */
export interface LocalizedArtist extends Artist {
  name: string;
  biography: string | null;
}

/** Each field narrows the list to artists linked to the lookup row with that slug. */
export interface ArtistFilter {
  style?: string;
  profession?: string;
  country?: string;
  keyword?: string;
  /** ISO 639-1 code: writers writing in this language. */
  language?: string;
}

/**
 * Read side of artists, and the pattern every catalog repository follows:
 *
 * - Names and texts come in the requested locale, else English, else (names only) the slug,
 *   through two LEFT JOINs on the translation table: one per locale, no subqueries.
 * - Lists are newest first and page by id: ids are UUIDv7, so time-ordered and unique, and the
 *   primary key is the index. `WHERE id < after` costs the same on every page.
 * - The *By* methods take many owner ids and run one query: the GraphQL layer batches the
 *   nested fields of a whole page through them (no N+1 queries).
 */
@Injectable()
export class ArtistsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** `extra`: columns of a table joined later (the owner id of a batched query). */
  private selectArtists<E extends Record<string, PgColumn>>(
    locale: string,
    extra = {} as E,
  ) {
    return localizedSelect(
      this.db,
      artists,
      artistTranslations,
      locale,
      (l) => ({
        ...extra,
        name: l.label('name'),
        biography: l.text('biography'),
      }),
    );
  }

  async findArtistBySlug(
    slug: string,
    locale: string,
  ): Promise<LocalizedArtist | undefined> {
    const [row] = await this.selectArtists(locale).where(
      eq(artists.slug, slug),
    );
    return row;
  }

  async artistsById(
    ids: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedArtist>> {
    const rows = await this.selectArtists(locale).where(
      inArray(artists.id, [...ids]),
    );
    return new Map(rows.map((row) => [row.id, row]));
  }

  async listArtists({
    first,
    after,
    filter = {},
    locale,
  }: ListArgs<ArtistFilter>): Promise<Page<LocalizedArtist>> {
    const rows = await this.selectArtists(locale)
      .where(
        and(
          after ? lt(artists.id, after) : undefined,
          linkedTo(this.db, artists.id, 'artistStyles', filter.style),
          linkedTo(this.db, artists.id, 'artistProfessions', filter.profession),
          linkedTo(this.db, artists.id, 'artistCountries', filter.country),
          linkedTo(this.db, artists.id, 'artistKeywords', filter.keyword),
          filter.language === undefined
            ? undefined
            : inArray(
                artists.id,
                this.db
                  .select({ id: artistLanguages.artistId })
                  .from(artistLanguages)
                  .where(eq(artistLanguages.languageCode, filter.language)),
              ),
        ),
      )
      .orderBy(desc(artists.id))
      .limit(first + 1);
    return pageOf(rows, first);
  }

  /** The artists of each work of a kind, in credit order. */
  async artistsByWork(
    kind: WorkKind,
    workIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedArtist[]>> {
    const credits = creditsOf(kind);
    const rows = await this.selectArtists(locale, { workId: credits.workId })
      .innerJoin(credits, eq(credits.artistId, artists.id))
      .where(inArray(credits.workId, [...workIds]))
      .orderBy(asc(credits.position), asc(artists.id));
    return groupBy(workIds, rows, (row) => row.workId, strip('workId'));
  }

  async languagesByArtist(
    artistIds: readonly string[],
  ): Promise<Map<string, CatalogLanguage[]>> {
    const rows = await this.db
      .select({
        artistId: artistLanguages.artistId,
        code: languages.code,
        names: languages.names,
      })
      .from(artistLanguages)
      .innerJoin(languages, eq(languages.code, artistLanguages.languageCode))
      .where(inArray(artistLanguages.artistId, [...artistIds]))
      .orderBy(asc(languages.code));
    return groupBy(artistIds, rows, (row) => row.artistId, strip('artistId'));
  }

  /**
   * Related artists, by slug. `forward`: the artists each one has as `kind` (its teachers, the
   * artists who influenced it); backward: the artists that have it as `kind` (its students,
   * the artists it influenced).
   */
  async relatedArtists(
    kind: ArtistRelation,
    forward: boolean,
    artistIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedArtist[]>> {
    const [mine, theirs] = forward
      ? [artistRelations.artistId, artistRelations.relatedArtistId]
      : [artistRelations.relatedArtistId, artistRelations.artistId];
    const rows = await this.selectArtists(locale, { ownerId: mine })
      .innerJoin(artistRelations, eq(theirs, artists.id))
      .where(and(eq(artistRelations.kind, kind), inArray(mine, [...artistIds])))
      .orderBy(asc(artists.slug));
    return groupBy(artistIds, rows, (row) => row.ownerId, strip('ownerId'));
  }

  /** Each artist's images, in display order. */
  async imagesByArtist(
    artistIds: readonly string[],
  ): Promise<Map<string, ImageUpload[]>> {
    const rows = await this.db
      .select({ artistId: artistImages.artistId, image: imageUploads })
      .from(artistImages)
      .innerJoin(imageUploads, eq(imageUploads.id, artistImages.imageId))
      .where(inArray(artistImages.artistId, [...artistIds]))
      .orderBy(asc(artistImages.position), asc(imageUploads.id));
    return groupBy(
      artistIds,
      rows,
      (row) => row.artistId,
      (row) => row.image,
    );
  }
}
