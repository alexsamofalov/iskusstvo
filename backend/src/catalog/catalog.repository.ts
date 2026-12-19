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
  artistProfessions,
  artistCountries,
  artistImages,
  artistKeywords,
  artistLanguages,
  artists,
  artistStyles,
  bookArtists,
  artistTranslations,
  artTypes,
  professions,
  countries,
  imageUploads,
  keywords,
  languages,
  musicGenres,
  musicTrackArtists,
  musicTrackGenres,
  musicTrackStyles,
  novelArtists,
  novelStyles,
  poemArtists,
  poemStyles,
  paintingArtists,
  paintingKeywords,
  paintings,
  paintingStyles,
  paintingTranslations,
  styleArtTypes,
  styles,
  type Artist,
  type ImageUpload,
  type Names,
  type Painting,
} from '../db/schema.js';

/** The fallback locale: every lookup has an English name, translations fall back to it. */
export const FALLBACK_LOCALE = 'en';

/** An artist with its name and biography in the requested locale (or the fallback). */
export interface LocalizedArtist extends Artist {
  name: string;
  biography: string | null;
}

export interface LocalizedPainting extends Painting {
  name: string;
  description: string | null;
}

/** A lookup row (style, country, keyword, profession); its label is picked per locale later. */
export interface Term {
  slug: string;
  names: Names;
}

/** A keyword with its weight in one work (painting, track). */
export interface WeightedTerm extends Term {
  weight: number;
}

export interface CatalogLanguage {
  code: string;
  names: Names;
}

export interface Page<T> {
  items: T[];
  hasNextPage: boolean;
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

export interface ListArgs<F> {
  first: number;
  /** The id of the last item of the previous page. */
  after?: string;
  filter?: F;
  locale: string;
}

/** The lookups linked to artists and works, by name (the keys of GraphQL fields). */
const TERM_LINKS = {
  artistStyles: { link: artistStyles, lookup: styles },
  artistCountries: { link: artistCountries, lookup: countries },
  artistKeywords: { link: artistKeywords, lookup: keywords },
  artistProfessions: { link: artistProfessions, lookup: professions },
  paintingStyles: { link: paintingStyles, lookup: styles },
  paintingKeywords: { link: paintingKeywords, lookup: keywords },
  musicTrackStyles: { link: musicTrackStyles, lookup: styles },
  musicTrackGenres: { link: musicTrackGenres, lookup: musicGenres },
  novelStyles: { link: novelStyles, lookup: styles },
  poemStyles: { link: poemStyles, lookup: styles },
} as const;
export type TermLink = keyof typeof TERM_LINKS;

/** The credits tables (who made a work), by kind of work. */
const CREDITS = {
  painting: paintingArtists,
  musicTrack: musicTrackArtists,
  novel: novelArtists,
  poem: poemArtists,
  book: bookArtists,
} as const;
export type CreditedWork = keyof typeof CREDITS;

/** All links share one shape; TypeScript can't call query methods on a union of tables. */
export function termLink(kind: TermLink) {
  return TERM_LINKS[kind] as (typeof TERM_LINKS)['artistStyles'];
}

/** Groups rows by owner id, keeping the query's order; every requested id gets a list. */
export function groupBy<T, R>(
  ids: readonly string[],
  rows: T[],
  ownerOf: (row: T) => string,
  toItem: (row: T) => R,
): Map<string, R[]> {
  const groups = new Map(ids.map((id) => [id, [] as R[]]));
  for (const row of rows) groups.get(ownerOf(row))?.push(toItem(row));
  return groups;
}

/** Drops the owner-id column a batched query added to each row. */
export function strip<K extends string>(key: K) {
  return <T extends Record<K, unknown>>(row: T): Omit<T, K> => {
    const { [key]: _owner, ...rest } = row;
    return rest;
  };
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

  /** Ids of the artists or paintings linked to the lookup row with this slug (a subquery). */
  private ownersOf(kind: TermLink, slug: string) {
    const { link, lookup } = termLink(kind);
    return this.db
      .select({ id: link.ownerId })
      .from(link)
      .innerJoin(lookup, eq(lookup.id, link.targetId))
      .where(eq(lookup.slug, slug));
  }

  // ─── Artists ───────────────────────────────────────────────────────────────

  /** `extra`: columns of a table joined later (the owner id of a batched query). */
  private selectArtists<
    E extends Record<string, PgColumn> = Record<never, never>,
  >(locale: string, extra = {} as E) {
    const t = alias(artistTranslations, 't');
    const en = alias(artistTranslations, 'en');
    return this.db
      .select({
        ...extra,
        ...getTableColumns(artists),
        name: sql<string>`coalesce(${t.name}, ${en.name}, ${artists.slug})`,
        biography: sql<
          string | null
        >`coalesce(${t.biography}, ${en.biography})`,
      })
      .from(artists)
      .leftJoin(t, and(eq(t.artistId, artists.id), eq(t.locale, locale)))
      .leftJoin(
        en,
        and(eq(en.artistId, artists.id), eq(en.locale, FALLBACK_LOCALE)),
      )
      .$dynamic();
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
    const linked = (kind: TermLink, slug: string | undefined) =>
      slug === undefined
        ? undefined
        : inArray(artists.id, this.ownersOf(kind, slug));
    const conditions: (SQL | undefined)[] = [
      after ? lt(artists.id, after) : undefined,
      linked('artistStyles', filter.style),
      linked('artistProfessions', filter.profession),
      linked('artistCountries', filter.country),
      linked('artistKeywords', filter.keyword),
      filter.language === undefined
        ? undefined
        : inArray(
            artists.id,
            this.db
              .select({ id: artistLanguages.artistId })
              .from(artistLanguages)
              .where(eq(artistLanguages.languageCode, filter.language)),
          ),
    ];
    const rows = await this.selectArtists(locale)
      .where(and(...conditions))
      .orderBy(desc(artists.id))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
  }

  /** The artists of each painting, in credit order. */
  async artistsByPainting(
    paintingIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedArtist[]>> {
    const rows = await this.selectArtists(locale, {
      paintingId: paintingArtists.workId,
    })
      .innerJoin(paintingArtists, eq(paintingArtists.artistId, artists.id))
      .where(inArray(paintingArtists.workId, [...paintingIds]))
      .orderBy(asc(paintingArtists.position), asc(artists.id));
    return groupBy(
      paintingIds,
      rows,
      (row) => row.paintingId,
      strip('paintingId'),
    );
  }

  /** The artists of each music track, in credit order. */
  async artistsByTrack(
    trackIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedArtist[]>> {
    const rows = await this.selectArtists(locale, {
      trackId: musicTrackArtists.workId,
    })
      .innerJoin(musicTrackArtists, eq(musicTrackArtists.artistId, artists.id))
      .where(inArray(musicTrackArtists.workId, [...trackIds]))
      .orderBy(asc(musicTrackArtists.position), asc(artists.id));
    return groupBy(trackIds, rows, (row) => row.trackId, strip('trackId'));
  }

  /** The artists of each work of a kind, in credit order. */
  async artistsByWork(
    kind: CreditedWork,
    workIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedArtist[]>> {
    // The credits tables share their columns (`credits()` in the schema), see termLink.
    const credits = CREDITS[kind] as typeof paintingArtists;
    const rows = await this.selectArtists(locale, { workId: credits.workId })
      .innerJoin(credits, eq(credits.artistId, artists.id))
      .where(inArray(credits.workId, [...workIds]))
      .orderBy(asc(credits.position), asc(artists.id));
    return groupBy(workIds, rows, (row) => row.workId, strip('workId'));
  }

  // ─── Paintings ─────────────────────────────────────────────────────────────

  private selectPaintings<
    E extends Record<string, PgColumn> = Record<never, never>,
  >(locale: string, extra = {} as E) {
    const t = alias(paintingTranslations, 't');
    const en = alias(paintingTranslations, 'en');
    return this.db
      .select({
        ...extra,
        ...getTableColumns(paintings),
        name: sql<string>`coalesce(${t.name}, ${en.name}, ${paintings.slug})`,
        description: sql<
          string | null
        >`coalesce(${t.description}, ${en.description})`,
      })
      .from(paintings)
      .leftJoin(t, and(eq(t.paintingId, paintings.id), eq(t.locale, locale)))
      .leftJoin(
        en,
        and(eq(en.paintingId, paintings.id), eq(en.locale, FALLBACK_LOCALE)),
      )
      .$dynamic();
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
    const linked = (kind: TermLink, slug: string | undefined) =>
      slug === undefined
        ? undefined
        : inArray(paintings.id, this.ownersOf(kind, slug));
    const conditions: (SQL | undefined)[] = [
      after ? lt(paintings.id, after) : undefined,
      linked('paintingStyles', filter.style),
      linked('paintingKeywords', filter.keyword),
      filter.artist === undefined
        ? undefined
        : inArray(
            paintings.id,
            this.db
              .select({ id: paintingArtists.workId })
              .from(paintingArtists)
              .innerJoin(artists, eq(artists.id, paintingArtists.artistId))
              .where(eq(artists.slug, filter.artist)),
          ),
      // Ranges overlap when each starts before the other ends; undated paintings drop out.
      filter.yearFrom === undefined
        ? undefined
        : gte(paintings.yearTo, filter.yearFrom),
      filter.yearTo === undefined
        ? undefined
        : lte(paintings.yearFrom, filter.yearTo),
    ];
    const rows = await this.selectPaintings(locale)
      .where(and(...conditions))
      .orderBy(desc(paintings.id))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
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
    const query = this.db
      .select({ slug: styles.slug, names: styles.names })
      .from(styles)
      .$dynamic();
    if (artType !== undefined)
      query
        .innerJoin(styleArtTypes, eq(styleArtTypes.ownerId, styles.id))
        .innerJoin(artTypes, eq(artTypes.id, styleArtTypes.targetId))
        .where(eq(artTypes.slug, artType));
    return query.orderBy(sql`${styles.names}->>'en'`);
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

  /** The lookup rows linked to each owner (artist or painting), by English name. */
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

  /** The keywords of each painting: heaviest in that painting first, then by English name. */
  async keywordsByPainting(
    paintingIds: readonly string[],
  ): Promise<Map<string, WeightedTerm[]>> {
    const rows = await this.db
      .select({
        paintingId: paintingKeywords.ownerId,
        slug: keywords.slug,
        names: keywords.names,
        weight: paintingKeywords.weight,
      })
      .from(paintingKeywords)
      .innerJoin(keywords, eq(keywords.id, paintingKeywords.targetId))
      .where(inArray(paintingKeywords.ownerId, [...paintingIds]))
      .orderBy(desc(paintingKeywords.weight), sql`${keywords.names}->>'en'`);
    return groupBy(
      paintingIds,
      rows,
      (row) => row.paintingId,
      strip('paintingId'),
    );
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
