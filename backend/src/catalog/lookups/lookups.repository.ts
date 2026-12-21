import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  artTypes,
  countries,
  keywords,
  museums,
  languages,
  moods,
  styleArtTypes,
  type Names,
  styles,
} from '../../db/schema/index.js';
import type {
  CatalogLanguage,
  Term,
  WeightedTerm,
} from '../shared/catalog.types.js';
import {
  keywordsOf,
  termLink,
  type TermLink,
  type WorkKind,
} from '../shared/links.js';
import { groupBy, linkedTo, strip } from '../shared/query-helpers.js';

/** A museum with its country (a lookup row, or null). */
export interface MuseumRow extends Term {
  id: string;
  wikidataId: string | null;
  country: Term | null;
}

/**
 * The lookup rows (styles, art types, countries, keywords, languages…) and the links every
 * feature has to them. Lookups are named in every language in one jsonb column, so no locale
 * here: the GraphQL layer picks the label.
 */
@Injectable()
export class LookupsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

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

  /** Every mood, by English name. */
  async listMoods(): Promise<Term[]> {
    return this.db
      .select({ slug: moods.slug, names: moods.names })
      .from(moods)
      .orderBy(sql`${moods.names}->>'en'`);
  }

  private selectMuseums() {
    const country = alias(countries, 'museum_country');
    return this.db
      .select({
        id: museums.id,
        slug: museums.slug,
        names: museums.names,
        wikidataId: museums.wikidataId,
        countrySlug: country.slug,
        countryNames: country.names,
      })
      .from(museums)
      .leftJoin(country, eq(country.id, museums.countryId))
      .$dynamic();
  }

  private static toMuseumRow(row: {
    id: string;
    slug: string;
    names: Names;
    wikidataId: string | null;
    countrySlug: string | null;
    countryNames: Names | null;
  }): MuseumRow {
    const { countrySlug, countryNames, ...museum } = row;
    return {
      ...museum,
      country:
        countrySlug && countryNames
          ? { slug: countrySlug, names: countryNames }
          : null,
    };
  }

  /** Every museum, by English name. */
  async listMuseums(): Promise<MuseumRow[]> {
    const rows = await this.selectMuseums().orderBy(
      sql`${museums.names}->>'en'`,
    );
    return rows.map((row) => LookupsRepository.toMuseumRow(row));
  }

  async museumsById(ids: readonly string[]): Promise<Map<string, MuseumRow>> {
    const rows = await this.selectMuseums().where(
      inArray(museums.id, [...ids]),
    );
    return new Map(
      rows.map((row) => [row.id, LookupsRepository.toMuseumRow(row)]),
    );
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
