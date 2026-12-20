import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  novelArtists,
  novels,
  novelTranslations,
  poemArtists,
  poemTexts,
  poems,
  poemTranslations,
  type Novel,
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

/** Novels and poems are stored alike, each kind in its own tables. */
export type LiteraryKind = 'novel' | 'poem';

const WORKS = {
  novel: {
    work: novels,
    translations: novelTranslations,
    artists: novelArtists,
    styles: 'novelStyles',
  },
  poem: {
    work: poems,
    translations: poemTranslations,
    artists: poemArtists,
    styles: 'poemStyles',
  },
} as const;

/** Both kinds share one shape (see shared/links.ts); TypeScript can't query a union of tables. */
export function worksOf(kind: LiteraryKind) {
  return WORKS[kind] as unknown as (typeof WORKS)['novel'];
}

/** A novel or a poem, with its title and description in the requested locale. */
export interface LocalizedWork extends Novel {
  title: string;
  description: string | null;
}

/** A poem's text in one language. */
export interface PoemTextRow {
  languageCode: string;
  text: string;
  /** In the poem's own language; any other is a translation. */
  isOriginal: boolean;
}

export interface LiteraryWorkFilter {
  /** Artist slug. */
  artist?: string;
  style?: string;
  keyword?: string;
  /** Mood slug. */
  mood?: string;
  /** ISO 639-1 code: works written in this language. */
  language?: string;
  /** Works whose year range overlaps [yearFrom, yearTo]; either end may be open. */
  yearFrom?: number;
  yearTo?: number;
}

/**
 * Read side of novels and poems, built like MusicRepository: localized titles with the English
 * fallback, id paging, and batched *By* methods. Every method takes the kind of work.
 */
@Injectable()
export class LiteratureRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** `extra`: columns of a table joined later (the owner id of a batched query). */
  private selectWorks<E extends Record<string, PgColumn>>(
    kind: LiteraryKind,
    locale: string,
    extra = {} as E,
  ) {
    const { work, translations } = worksOf(kind);
    return localizedSelect(this.db, work, translations, locale, (l) => ({
      ...extra,
      title: l.label('title'),
      description: l.text('description'),
    }));
  }

  async findBySlug(
    kind: LiteraryKind,
    slug: string,
    locale: string,
  ): Promise<LocalizedWork | undefined> {
    const { work } = worksOf(kind);
    const [row] = await this.selectWorks(kind, locale).where(
      eq(work.slug, slug),
    );
    return row;
  }

  async list(
    kind: LiteraryKind,
    { first, after, filter = {}, locale }: ListArgs<LiteraryWorkFilter>,
  ): Promise<Page<LocalizedWork>> {
    const { work, styles } = worksOf(kind);
    const rows = await this.selectWorks(kind, locale)
      .where(
        and(
          after ? lt(work.id, after) : undefined,
          linkedTo(this.db, work.id, styles, filter.style),
          hasKeyword(this.db, work.id, kind, filter.keyword),
          linkedTo(this.db, work.id, MOODS[kind], filter.mood),
          creditedTo(this.db, work.id, kind, filter.artist),
          filter.language === undefined
            ? undefined
            : eq(work.languageCode, filter.language),
          yearsOverlap(work, filter.yearFrom, filter.yearTo),
        ),
      )
      .orderBy(desc(work.id))
      .limit(first + 1);
    return pageOf(rows, first);
  }

  async worksById(
    kind: LiteraryKind,
    ids: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedWork>> {
    const { work } = worksOf(kind);
    const rows = await this.selectWorks(kind, locale).where(
      inArray(work.id, [...ids]),
    );
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Each artist's works of this kind, earliest first (undated last). */
  async worksByArtist(
    kind: LiteraryKind,
    artistIds: readonly string[],
    locale: string,
  ): Promise<Map<string, LocalizedWork[]>> {
    const { work, artists: credits } = worksOf(kind);
    const rows = await this.selectWorks(kind, locale, {
      artistId: credits.artistId,
    })
      .innerJoin(credits, eq(credits.workId, work.id))
      .where(inArray(credits.artistId, [...artistIds]))
      .orderBy(sql`${work.yearFrom} ASC NULLS LAST`, asc(work.id));
    return groupBy(artistIds, rows, (row) => row.artistId, strip('artistId'));
  }

  /**
   * The texts of each poem: the original first, then translations by language code; only the
   * one in `language` when it is given.
   */
  async textsByPoem(
    poemIds: readonly string[],
    language?: string,
  ): Promise<Map<string, PoemTextRow[]>> {
    const isOriginal = sql<boolean>`${poemTexts.languageCode} = ${poems.languageCode}`;
    const rows = await this.db
      .select({
        poemId: poemTexts.poemId,
        languageCode: poemTexts.languageCode,
        text: poemTexts.text,
        isOriginal,
      })
      .from(poemTexts)
      .innerJoin(poems, eq(poems.id, poemTexts.poemId))
      .where(
        and(
          inArray(poemTexts.poemId, [...poemIds]),
          language === undefined
            ? undefined
            : eq(poemTexts.languageCode, language),
        ),
      )
      .orderBy(desc(isOriginal), asc(poemTexts.languageCode));
    return groupBy(poemIds, rows, (row) => row.poemId, strip('poemId'));
  }
}
