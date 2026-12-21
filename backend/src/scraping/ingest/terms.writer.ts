import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../db/db.module.js';
import {
  countries,
  keywords,
  museums,
  professions,
  styles,
  type Names,
} from '../../db/schema/index.js';
import type { MuseumRef, TermRef } from '../scraped.js';
import { slugify } from '../slug.js';

/** The lookups scrapers fill: each has id, slug, names and wikidata_id. */
const TERM_TABLES = { styles, keywords, countries, professions, museums };
export type TermTable = keyof typeof TERM_TABLES;

/** Adds the locales a row doesn't have yet; the names it has are kept. */
function missingLocales(have: Names, incoming: Names): Names | undefined {
  const added = Object.entries(incoming).filter(
    ([locale, name]) => name && !have[locale],
  );
  return added.length > 0
    ? ({ ...Object.fromEntries(added), ...have } as Names)
    : undefined;
}

/**
 * Finds or creates lookup rows from what sources say: by Wikidata id first, else by slug (the
 * English name's, unless the source gives one). A found row gains the locales it lacked and
 * its Wikidata id; a slug taken by a different Wikidata item gets the item's id appended.
 */
@Injectable()
export class TermsWriter {
  async ensure(db: DbExecutor, kind: TermTable, ref: TermRef): Promise<string> {
    // Same columns in every term table: TypeScript can't query a union of tables.
    const table = TERM_TABLES[kind] as typeof styles;
    const qid = ref.wikidataId;
    const select = {
      id: table.id,
      names: table.names,
      wikidataId: table.wikidataId,
    };

    if (qid) {
      const [row] = await db
        .select(select)
        .from(table)
        .where(eq(table.wikidataId, qid));
      if (row) return this.merge(db, table, row, ref);
    }

    if (kind === 'countries' && ref.isoCode) {
      const [row] = await db
        .select(select)
        .from(countries)
        .where(eq(countries.isoCode, ref.isoCode.toUpperCase()));
      if (row) return this.merge(db, table, row, ref);
    }

    let slug = ref.slug ?? slugify(ref.names.en, qid?.toLowerCase() ?? 'term');
    const [bySlug] = await db
      .select(select)
      .from(table)
      .where(eq(table.slug, slug));
    if (bySlug) {
      if (!qid || !bySlug.wikidataId || bySlug.wikidataId === qid)
        return this.merge(db, table, bySlug, ref);
      slug = `${slug}-${qid.toLowerCase()}`;
    }

    const [inserted] = await db
      .insert(table)
      .values({
        slug,
        names: ref.names,
        wikidataId: qid ?? null,
        ...(kind === 'countries' && ref.isoCode
          ? { isoCode: ref.isoCode.toUpperCase() }
          : {}),
      })
      .onConflictDoNothing()
      .returning({ id: table.id });
    if (inserted) return inserted.id;
    // Inserted by someone else meanwhile (same slug or Wikidata id).
    const [row] = await db
      .select({ id: table.id })
      .from(table)
      .where(qid ? eq(table.wikidataId, qid) : eq(table.slug, slug));
    if (!row) throw new Error(`Could not create ${kind} "${slug}"`);
    return row.id;
  }

  /** A museum and its country. */
  async ensureMuseum(db: DbExecutor, ref: MuseumRef): Promise<string> {
    const id = await this.ensure(db, 'museums', ref);
    if (ref.country) {
      const countryId = await this.ensure(db, 'countries', ref.country);
      await db
        .update(museums)
        .set({ countryId })
        .where(sql`${museums.id} = ${id} AND ${museums.countryId} IS NULL`);
    }
    return id;
  }

  private async merge(
    db: DbExecutor,
    table: typeof styles,
    row: { id: string; names: Names; wikidataId: string | null },
    ref: TermRef,
  ): Promise<string> {
    const names = missingLocales(row.names, ref.names);
    const wikidataId = row.wikidataId ? undefined : ref.wikidataId;
    if (names || wikidataId)
      await db
        .update(table)
        .set({
          ...(names ? { names } : {}),
          ...(wikidataId ? { wikidataId } : {}),
        })
        .where(eq(table.id, row.id));
    return row.id;
  }
}
