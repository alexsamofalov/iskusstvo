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
  keywords,
  languages,
  novelArtists,
  novelKeywords,
  novels,
  novelTranslations,
  poemArtists,
  poemKeywords,
  poems,
  poemTranslations,
  type Novel,
} from '../db/schema/index.js';
import {
  FALLBACK_LOCALE,
  groupBy,
  strip,
  termLink,
  type CatalogLanguage,
  type ListArgs,
  type Page,
  type WeightedTerm,
} from './catalog.repository.js';

/** Novels and poems are stored alike, each kind in its own tables. */
export type LiteraryKind = 'novel' | 'poem';

const WORKS = {
  novel: {
    work: novels,
    translations: novelTranslations,
    keywords: novelKeywords,
    artists: novelArtists,
    styles: 'novelStyles',
  },
  poem: {
    work: poems,
    translations: poemTranslations,
    keywords: poemKeywords,
    artists: poemArtists,
    styles: 'poemStyles',
  },
} as const;

/** Both kinds share one shape (see termLink); TypeScript can't query a union of tables. */
export function worksOf(kind: LiteraryKind) {
  return WORKS[kind] as unknown as (typeof WORKS)['novel'];
}

/** A novel or a poem, with its title and description in the requested locale. */
export interface LocalizedWork extends Novel {
  title: string;
  description: string | null;
}

export interface LiteraryWorkFilter {
  /** Artist slug. */
  artist?: string;
  style?: string;
  keyword?: string;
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
  private selectWorks<
    E extends Record<string, PgColumn> = Record<never, never>,
  >(kind: LiteraryKind, locale: string, extra = {} as E) {
    const { work, translations } = worksOf(kind);
    const t = alias(translations, 't');
    const en = alias(translations, 'en');
    return this.db
      .select({
        ...extra,
        ...getTableColumns(work),
        title: sql<string>`coalesce(${t.title}, ${en.title}, ${work.slug})`,
        description: sql<
          string | null
        >`coalesce(${t.description}, ${en.description})`,
      })
      .from(work)
      .leftJoin(t, and(eq(t.ownerId, work.id), eq(t.locale, locale)))
      .leftJoin(
        en,
        and(eq(en.ownerId, work.id), eq(en.locale, FALLBACK_LOCALE)),
      )
      .$dynamic();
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
    const {
      work,
      keywords: workKeywords,
      artists: credits,
      styles,
    } = worksOf(kind);
    const style = termLink(styles);
    const conditions: (SQL | undefined)[] = [
      after ? lt(work.id, after) : undefined,
      filter.style === undefined
        ? undefined
        : inArray(
            work.id,
            this.db
              .select({ id: style.link.ownerId })
              .from(style.link)
              .innerJoin(style.lookup, eq(style.lookup.id, style.link.targetId))
              .where(eq(style.lookup.slug, filter.style)),
          ),
      filter.keyword === undefined
        ? undefined
        : inArray(
            work.id,
            this.db
              .select({ id: workKeywords.ownerId })
              .from(workKeywords)
              .innerJoin(keywords, eq(keywords.id, workKeywords.targetId))
              .where(eq(keywords.slug, filter.keyword)),
          ),
      filter.artist === undefined
        ? undefined
        : inArray(
            work.id,
            this.db
              .select({ id: credits.workId })
              .from(credits)
              .innerJoin(artists, eq(artists.id, credits.artistId))
              .where(eq(artists.slug, filter.artist)),
          ),
      filter.language === undefined
        ? undefined
        : eq(work.languageCode, filter.language),
      // Ranges overlap when each starts before the other ends; undated works drop out.
      filter.yearFrom === undefined
        ? undefined
        : gte(work.yearTo, filter.yearFrom),
      filter.yearTo === undefined
        ? undefined
        : lte(work.yearFrom, filter.yearTo),
    ];
    const rows = await this.selectWorks(kind, locale)
      .where(and(...conditions))
      .orderBy(desc(work.id))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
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

  /** The keywords of each work: heaviest in that work first, then by English name. */
  async keywordsByWork(
    kind: LiteraryKind,
    workIds: readonly string[],
  ): Promise<Map<string, WeightedTerm[]>> {
    const { keywords: workKeywords } = worksOf(kind);
    const rows = await this.db
      .select({
        workId: workKeywords.ownerId,
        slug: keywords.slug,
        names: keywords.names,
        weight: workKeywords.weight,
      })
      .from(workKeywords)
      .innerJoin(keywords, eq(keywords.id, workKeywords.targetId))
      .where(inArray(workKeywords.ownerId, [...workIds]))
      .orderBy(desc(workKeywords.weight), sql`${keywords.names}->>'en'`);
    return groupBy(workIds, rows, (row) => row.workId, strip('workId'));
  }

  /** Languages by ISO code: the original language of a work, the language of a book. */
  async languagesByCode(
    codes: readonly string[],
  ): Promise<Map<string, CatalogLanguage>> {
    const rows = await this.db
      .select({ code: languages.code, names: languages.names })
      .from(languages)
      .where(inArray(languages.code, [...codes]));
    return new Map(rows.map((row) => [row.code, row]));
  }
}
