import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  artistImages,
  artistLanguages,
  artists,
  artistTranslations,
  artTypes,
  imageUploads,
  keywords,
  languages,
  paintingArtists,
  paintings,
  paintingTranslations,
  styleArtTypes,
  styles,
  type Artist,
  type ImageUpload,
  type Painting,
} from '../db/schema/index.js';
import type {
  CatalogLanguage,
  ListArgs,
  Page,
  Term,
  WeightedTerm,
} from './shared/catalog.types.js';
import {
  creditsOf,
  keywordsOf,
  termLink,
  type TermLink,
  type WorkKind,
} from './shared/links.js';
import {
  creditedTo,
  groupBy,
  hasKeyword,
  linkedTo,
  localizedSelect,
  pageOf,
  strip,
  yearsOverlap,
} from './shared/query-helpers.js';

/** An artist with its name and biography in the requested locale (or the fallback). */
export interface LocalizedArtist extends Artist {
  name: string;
  biography: string | null;
}

export interface LocalizedPainting extends Painting {
  name: string;
  description: string | null;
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

export interface PaintingFilter {
  /** Artist slug. */
  artist?: string;
  style?: string;
  keyword?: string;
  /** Paintings whose year range overlaps [yearFrom, yearTo]; either end may be open. */
  yearFrom?: number;
  yearTo?: number;
}

/**
 * Read side of the catalog.
 *
 * - Names and texts come in the requested locale, else English, else (names only) the slug,
 *   through two LEFT JOINs on the translation table: one per locale, no subqueries.
 * - Lists are newest first and page by id: ids are UUIDv7, so time-ordered and unique, and the
 *   primary key is the index. `WHERE id < after` costs the same on every page.
 * - The *By* methods take many owner ids and run one query: the GraphQL layer batches the
 *   nested fields of a whole page through them (no N+1 queries).
 */
@Injectable()
export class CatalogRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  // ─── Artists ───────────────────────────────────────────────────────────────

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

  // ─── Paintings ─────────────────────────────────────────────────────────────

  private selectPaintings<E extends Record<string, PgColumn>>(
    locale: string,
    extra = {} as E,
  ) {
    return localizedSelect(
      this.db,
      paintings,
      paintingTranslations,
      locale,
      (l) => ({
        ...extra,
        name: l.label('name'),
        description: l.text('description'),
      }),
    );
  }

  async findPaintingBySlug(
    slug: string,
    locale: string,
  ): Promise<LocalizedPainting | undefined> {
    const [row] = await this.selectPaintings(locale).where(
      eq(paintings.slug, slug),
    );
    return row;
  }

  async listPaintings({
    first,
    after,
    filter = {},
    locale,
  }: ListArgs<PaintingFilter>): Promise<Page<LocalizedPainting>> {
    const rows = await this.selectPaintings(locale)
      .where(
        and(
          after ? lt(paintings.id, after) : undefined,
          linkedTo(this.db, paintings.id, 'paintingStyles', filter.style),
          hasKeyword(this.db, paintings.id, 'painting', filter.keyword),
          creditedTo(this.db, paintings.id, 'painting', filter.artist),
          yearsOverlap(paintings, filter.yearFrom, filter.yearTo),
        ),
      )
      .orderBy(desc(paintings.id))
      .limit(first + 1);
    return pageOf(rows, first);
  }

  /** Each artist's paintings, earliest first (undated last). */
  async paintingsByArtist(
    artistIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedPainting[]>> {
    const rows = await this.selectPaintings(locale, {
      artistId: paintingArtists.artistId,
    })
      .innerJoin(paintingArtists, eq(paintingArtists.workId, paintings.id))
      .where(inArray(paintingArtists.artistId, [...artistIds]))
      .orderBy(sql`${paintings.yearFrom} ASC NULLS LAST`, asc(paintings.id));
    return groupBy(artistIds, rows, (row) => row.artistId, strip('artistId'));
  }

  // ─── Lookups and images ────────────────────────────────────────────────────

  /** Every style, by English name; with `artType`, only the styles that apply to it. */
  async listStyles(artType?: string): Promise<Term[]> {
    return this.db
      .select({ slug: styles.slug, names: styles.names })
      .from(styles)
      .where(linkedTo(this.db, styles.id, 'styleArtTypes', artType))
      .orderBy(sql`${styles.names}->>'en'`);
  }

  /** Every kind of art, by English name. */
  async listArtTypes(): Promise<Term[]> {
    return this.db
      .select({ slug: artTypes.slug, names: artTypes.names })
      .from(artTypes)
      .orderBy(sql`${artTypes.names}->>'en'`);
  }

  /** The kinds of art each style applies to, by English name; keyed by style slug. */
  async artTypesByStyle(
    styleSlugs: readonly string[],
  ): Promise<Map<string, Term[]>> {
    const rows = await this.db
      .select({
        styleSlug: styles.slug,
        slug: artTypes.slug,
        names: artTypes.names,
      })
      .from(styleArtTypes)
      .innerJoin(styles, eq(styles.id, styleArtTypes.ownerId))
      .innerJoin(artTypes, eq(artTypes.id, styleArtTypes.targetId))
      .where(inArray(styles.slug, [...styleSlugs]))
      .orderBy(sql`${artTypes.names}->>'en'`);
    return groupBy(
      styleSlugs,
      rows,
      (row) => row.styleSlug,
      strip('styleSlug'),
    );
  }

  /** The lookup rows linked to each owner (artist or work), by English name. */
  async termsBy(
    kind: TermLink,
    ownerIds: readonly string[],
  ): Promise<Map<string, Term[]>> {
    const { link, lookup } = termLink(kind);
    const rows = await this.db
      .select({ ownerId: link.ownerId, slug: lookup.slug, names: lookup.names })
      .from(link)
      .innerJoin(lookup, eq(lookup.id, link.targetId))
      .where(inArray(link.ownerId, [...ownerIds]))
      .orderBy(sql`${lookup.names}->>'en'`);
    return groupBy(ownerIds, rows, (row) => row.ownerId, strip('ownerId'));
  }

  /** The keywords of each work of a kind: heaviest in that work first, then by English name. */
  async keywordsBy(
    kind: WorkKind,
    workIds: readonly string[],
  ): Promise<Map<string, WeightedTerm[]>> {
    const link = keywordsOf(kind);
    const rows = await this.db
      .select({
        workId: link.ownerId,
        slug: keywords.slug,
        names: keywords.names,
        weight: link.weight,
      })
      .from(link)
      .innerJoin(keywords, eq(keywords.id, link.targetId))
      .where(inArray(link.ownerId, [...workIds]))
      .orderBy(desc(link.weight), sql`${keywords.names}->>'en'`);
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

  async imagesById(ids: readonly string[]): Promise<Map<string, ImageUpload>> {
    const rows = await this.db
      .select()
      .from(imageUploads)
      .where(inArray(imageUploads.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row]));
  }
}
