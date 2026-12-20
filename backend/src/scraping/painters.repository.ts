import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import {
  artists,
  artistSources,
  artistTranslations,
} from '../db/schema/index.js';
import type { PainterRef } from './scraped.js';

/** Reads painters the way scrapers look them up. */
@Injectable()
export class PaintersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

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

  /** The painters to scrape: these Wikidata ids, or every painter that has one. */
  async painterIds(wikidataIds?: readonly string[]): Promise<string[]> {
    const rows = await this.db
      .select({ id: artists.id })
      .from(artists)
      .where(
        wikidataIds?.length
          ? inArray(artists.wikidataId, [...wikidataIds])
          : isNotNull(artists.wikidataId),
      )
      .orderBy(asc(artists.id));
    return rows.map((r) => r.id);
  }
}
