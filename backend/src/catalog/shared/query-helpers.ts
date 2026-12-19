import {
  and,
  eq,
  getTableColumns,
  gte,
  inArray,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { Database } from '../../db/db.module.js';
import { artists, keywords } from '../../db/schema/index.js';
import { FALLBACK_LOCALE, type Page } from './catalog.types.js';
import {
  creditsOf,
  keywordsOf,
  termLink,
  type TermLink,
  type WorkKind,
} from './links.js';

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

/** One page from `first + 1` rows: the extra row only says that another page follows. */
export function pageOf<T>(rows: T[], first: number): Page<T> {
  return { items: rows.slice(0, first), hasNextPage: rows.length > first };
}

/** The columns every `*_translations` table has (`translations()` in the schema). */
type TranslationTable = PgTable & { ownerId: PgColumn; locale: PgColumn };

/** Builds the localized columns of a select; see localizedSelect. */
export interface Localize<Tr> {
  /** A name: the locale's, else English, else the row's slug. Never null. */
  label(field: keyof Tr & string): SQL<string>;
  /** A text: the locale's, else English, else null. */
  text(field: keyof Tr & string): SQL<string | null>;
}

/**
 * Selects every column of `table` plus the localized ones `fields` builds, through two LEFT
 * JOINs on the translation table (one per locale, no subqueries). `fields` may also add
 * columns of a table the caller joins later (the owner id of a batched query).
 *
 *   localizedSelect(db, artists, artistTranslations, locale, (l) => ({
 *     name: l.label('name'),
 *     biography: l.text('biography'),
 *   }))
 */
export function localizedSelect<
  W extends PgTable & { id: PgColumn; slug: PgColumn },
  Tr extends TranslationTable,
  F extends Record<string, SQL | PgColumn>,
>(
  db: Database,
  table: W,
  translations: Tr,
  locale: string,
  fields: (localize: Localize<Tr>) => F,
) {
  // Aliased copies of one table: the column names are known, their types are not needed.
  const t = alias(translations, 't') as unknown as Record<string, PgColumn>;
  const en = alias(translations, 'en') as unknown as Record<string, PgColumn>;
  const localize: Localize<Tr> = {
    label: (field) =>
      sql<string>`coalesce(${t[field]}, ${en[field]}, ${table.slug})`,
    text: (field) => sql<string | null>`coalesce(${t[field]}, ${en[field]})`,
  };
  return db
    .select({ ...getTableColumns(table), ...fields(localize) })
    .from(table as PgTable)
    .leftJoin(
      t as unknown as PgTable,
      and(eq(t.ownerId!, table.id), eq(t.locale!, locale)),
    )
    .leftJoin(
      en as unknown as PgTable,
      and(eq(en.ownerId!, table.id), eq(en.locale!, FALLBACK_LOCALE)),
    )
    .$dynamic();
}

/*
 * List filters. Each takes the id column of the listed table and the filter value, and returns
 * undefined when the value is not set, so a list writes `and(linkedTo(...), hasKeyword(...))`.
 */

/** Owners linked to the lookup row with this slug (a style, a country, a genre…). */
export function linkedTo(
  db: Database,
  id: PgColumn,
  kind: TermLink,
  slug: string | undefined,
): SQL | undefined {
  if (slug === undefined) return undefined;
  const { link, lookup } = termLink(kind);
  return inArray(
    id,
    db
      .select({ id: link.ownerId })
      .from(link)
      .innerJoin(lookup, eq(lookup.id, link.targetId))
      .where(eq(lookup.slug, slug)),
  );
}

/** Works that have the keyword with this slug, whatever its weight. */
export function hasKeyword(
  db: Database,
  id: PgColumn,
  kind: WorkKind,
  slug: string | undefined,
): SQL | undefined {
  if (slug === undefined) return undefined;
  const link = keywordsOf(kind);
  return inArray(
    id,
    db
      .select({ id: link.ownerId })
      .from(link)
      .innerJoin(keywords, eq(keywords.id, link.targetId))
      .where(eq(keywords.slug, slug)),
  );
}

/** Works credited to the artist with this slug. */
export function creditedTo(
  db: Database,
  id: PgColumn,
  kind: WorkKind,
  artistSlug: string | undefined,
): SQL | undefined {
  if (artistSlug === undefined) return undefined;
  const credits = creditsOf(kind);
  return inArray(
    id,
    db
      .select({ id: credits.workId })
      .from(credits)
      .innerJoin(artists, eq(artists.id, credits.artistId))
      .where(eq(artists.slug, artistSlug)),
  );
}

/**
 * Rows whose year range overlaps [from, to]; either end may be open. Ranges overlap when each
 * starts before the other ends, so undated rows drop out.
 */
export function yearsOverlap(
  table: { yearFrom: PgColumn; yearTo: PgColumn },
  from: number | undefined,
  to: number | undefined,
): SQL | undefined {
  return and(
    from === undefined ? undefined : gte(table.yearTo, from),
    to === undefined ? undefined : lte(table.yearFrom, to),
  );
}
