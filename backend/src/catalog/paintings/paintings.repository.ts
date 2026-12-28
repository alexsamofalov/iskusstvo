import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  museums,
  paintingArtists,
  paintings,
  paintingTranslations,
  type Painting,
} from '../../db/schema/index.js';
import type { ListArgs, Page } from '../shared/catalog.types.js';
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

export interface LocalizedPainting extends Painting {
  name: string;
  description: string | null;
  medium: string | null;
}

export interface PaintingFilter {
  /** Artist slug. */
  artist?: string;
  style?: string;
  keyword?: string;
  /** Mood slug. */
  mood?: string;
  /** Museum slug. */
  museum?: string;
  /** Paintings whose year range overlaps [yearFrom, yearTo]; either end may be open. */
  yearFrom?: number;
  yearTo?: number;
}

/** Read side of paintings, built like ArtistsRepository. */
@Injectable()
export class PaintingsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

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
        medium: l.text('medium'),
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

  async paintingsById(
    ids: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedPainting>> {
    const rows = await this.selectPaintings(locale).where(
      inArray(paintings.id, [...ids]),
    );
    return new Map(rows.map((row) => [row.id, row]));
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
          linkedTo(this.db, paintings.id, MOODS.painting, filter.mood),
          creditedTo(this.db, paintings.id, 'painting', filter.artist),
          yearsOverlap(paintings, filter.yearFrom, filter.yearTo),
          filter.museum === undefined
            ? undefined
            : inArray(
                paintings.museumId,
                this.db
                  .select({ id: museums.id })
                  .from(museums)
                  .where(eq(museums.slug, filter.museum)),
              ),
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
}
