import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  artists,
  artistLanguages,
  artistSources,
  artistTranslations,
} from '../db/schema/index.js';
import {
  RANK_COLUMNS,
  type RankList,
} from './painters/painter-ingest.service.js';
import type { Localized, PainterRef } from './scraped.js';

/** Reads painters the way scrapers look them up. */
@Injectable()
export class PaintersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** ISO codes of the languages a writer wrote in. */
  async languagesOf(artistId: string): Promise<string[]> {
    const rows = await this.db
      .select({ code: artistLanguages.languageCode })
      .from(artistLanguages)
      .where(eq(artistLanguages.artistId, artistId));
    return rows.map((r) => r.code);
  }

  async painterRef(artistId: string): Promise<PainterRef | undefined> {
    const [artist] = await this.db
      .select()
      .from(artists)
      .where(eq(artists.id, artistId));
    if (!artist) return undefined;
    const [names, sources] = await Promise.all([
      this.db
        .select({
          locale: artistTranslations.locale,
          name: artistTranslations.name,
        })
        .from(artistTranslations)
        .where(eq(artistTranslations.ownerId, artistId)),
      this.db
        .select({
          source: artistSources.source,
          externalId: artistSources.externalId,
        })
        .from(artistSources)
        .where(eq(artistSources.ownerId, artistId)),
    ]);
    return {
      artistId,
      slug: artist.slug,
      wikidataId: artist.wikidataId,
      names: {
        en: artist.slug.replace(/-/g, ' '),
        ...Object.fromEntries(names.map((n) => [n.locale, n.name])),
      },
      birthYear: artist.birthYear,
      deathYear: artist.deathYear,
      // Wikipedia articles are one row per language: not an id of the painter in a source.
      sourceIds: Object.fromEntries(
        sources
          .filter((s) => s.source !== 'wikipedia')
          .map((s) => [s.source, s.externalId]),
      ),
    };
  }

  /** Takes people off a list (painters by default) who are no longer on it. */
  async clearRanksExcept(
    qids: readonly string[],
    list: RankList = 'painters',
  ): Promise<void> {
    const column = RANK_COLUMNS[list];
    await this.db
      .update(artists)
      .set({ [column]: null })
      .where(
        and(
          isNotNull(artists[column]),
          or(
            isNull(artists.wikidataId),
            notInArray(artists.wikidataId, [...qids]),
          ),
        ),
      );
  }

  /**
   * The people to scrape, most popular first: these Wikidata ids, or the people on the list
   * (painters by default; step 1), or the first `top` of them.
   */
  /** Everyone on a list with their names, by rank: to tell namesakes apart. */
  async rankedPeople(
    list: RankList,
  ): Promise<
    { artistId: string; slug: string; names: Localized; rank: number | null }[]
  > {
    const rank = artists[RANK_COLUMNS[list]];
    const rows = await this.db
      .select({
        id: artists.id,
        slug: artists.slug,
        rank,
        locale: artistTranslations.locale,
        name: artistTranslations.name,
      })
      .from(artists)
      .leftJoin(artistTranslations, eq(artistTranslations.ownerId, artists.id))
      .where(isNotNull(rank))
      .orderBy(asc(rank));
    const people = new Map<
      string,
      { artistId: string; slug: string; names: Localized; rank: number | null }
    >();
    for (const r of rows) {
      const person = people.get(r.id) ?? {
        artistId: r.id,
        slug: r.slug,
        names: { en: r.slug.replace(/-/g, ' ') },
        rank: r.rank,
      };
      if (r.locale && r.name) person.names[r.locale] = r.name;
      people.set(r.id, person);
    }
    return [...people.values()];
  }

  async painterIds(
    wikidataIds?: readonly string[],
    top?: number,
    list: RankList = 'painters',
  ): Promise<string[]> {
    const rank = artists[RANK_COLUMNS[list]];
    const query = this.db
      .select({ id: artists.id })
      .from(artists)
      .where(
        wikidataIds?.length
          ? inArray(artists.wikidataId, [...wikidataIds])
          : isNotNull(rank),
      )
      .orderBy(sql`${rank} ASC NULLS LAST`, asc(artists.id));
    const rows = await (top ? query.limit(top) : query);
    return rows.map((r) => r.id);
  }
}
