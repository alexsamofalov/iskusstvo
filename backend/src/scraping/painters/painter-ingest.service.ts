import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { DRIZZLE, type Database, type DbExecutor } from '../../db/db.module.js';
import {
  artistCountries,
  artistImages,
  artistRelations,
  artists,
  artistSources,
  artistTranslations,
  countries,
  languages,
  type ArtistRelation,
} from '../../db/schema/index.js';
import { termLink, type TermLink } from '../../catalog/shared/links.js';
import { ImagesService } from '../../images/images.service.js';
import { TermsWriter, type TermTable } from '../ingest/terms.writer.js';
import { slugify } from '../slug.js';
import type { PainterDetails } from './painter-details.js';

/** The lists people are ranked on, each with its own column of artists. */
export const RANK_LISTS = ['painters', 'composers', 'writers'] as const;
export type RankList = (typeof RANK_LISTS)[number];
export const RANK_COLUMNS = {
  painters: 'topRank',
  composers: 'composerRank',
  writers: 'writerRank',
} as const satisfies Record<RankList, keyof typeof artists.$inferSelect>;

export interface PainterRank {
  rank: number;
  popularity: number;
  /** The list the rank is on; painters when not given. */
  list?: RankList;
}

/**
 * Merges a painter's Wikidata details into the catalog, in one transaction; safe to repeat.
 * A painter is matched by Wikidata id, else by the slug of their English name when that row
 * has no Wikidata id yet (a painter added by hand). Names add the locales an artist lacks;
 * years fill empty ones; countries, professions, movements (styles) and genres (keywords) are
 * linked, created when new. The portrait is imported only when it is public domain or CC0 and
 * the artist has no image yet.
 */
@Injectable()
export class PainterIngestService {
  private readonly logger = new Logger(PainterIngestService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly terms: TermsWriter,
    private readonly images: ImagesService,
  ) {}

  async ingest(
    details: PainterDetails,
    rank?: PainterRank,
  ): Promise<{ artistId: string; created: boolean }> {
    const locales = new Set(
      (
        await this.db
          .select({ code: languages.code })
          .from(languages)
          .where(eq(languages.isLocale, true))
      ).map((l) => l.code),
    );
    const result = await this.db.transaction(async (tx) => {
      const found = await this.findArtist(tx, details);
      const artistId = found ?? (await this.createArtist(tx, details));
      await this.updateFacts(tx, artistId, details, rank);
      const names = Object.entries(details.names).filter(
        ([locale, name]) => name && locales.has(locale),
      );
      if (names.length)
        await tx
          .insert(artistTranslations)
          .values(
            names.map(([locale, name]) => ({
              ownerId: artistId,
              locale,
              name: name!,
            })),
          )
          .onConflictDoNothing();
      // Earlier runs linked citizenships of states that no longer exist; the present-day
      // country replaces them.
      if (details.countries.length)
        await this.dropHistoricCountries(tx, artistId);
      await this.link(
        tx,
        artistId,
        'countries',
        'artistCountries',
        details.countries,
      );
      await this.link(
        tx,
        artistId,
        'professions',
        'artistProfessions',
        details.professions,
      );
      await this.link(
        tx,
        artistId,
        'styles',
        'artistStyles',
        details.movements,
      );
      await this.link(
        tx,
        artistId,
        'keywords',
        'artistKeywords',
        details.genres,
      );
      if (details.sources.length)
        await tx
          .insert(artistSources)
          .values(
            details.sources.map((s) => ({
              ownerId: artistId,
              source: s.source,
              externalId: s.externalId,
              url: s.url ?? null,
            })),
          )
          .onConflictDoUpdate({
            target: [artistSources.source, artistSources.externalId],
            set: { url: sql`excluded.url`, fetchedAt: sql`now()` },
          });
      return { artistId, created: !found };
    });
    if (details.portrait) await this.attachPortrait(result.artistId, details);
    return result;
  }

  /**
   * Links teachers and influences between painters we have: (artist, related) Wikidata ids.
   * Pairs with a painter we don't have are skipped.
   */
  async linkRelations(
    pairs: readonly { artist: string; related: string; kind: ArtistRelation }[],
  ): Promise<number> {
    if (!pairs.length) return 0;
    const qids = [...new Set(pairs.flatMap((p) => [p.artist, p.related]))];
    const rows = await this.db
      .select({ id: artists.id, qid: artists.wikidataId })
      .from(artists)
      .where(inArray(artists.wikidataId, qids));
    const idOf = new Map(rows.map((r) => [r.qid, r.id]));
    const values = pairs
      .map((p) => ({
        artistId: idOf.get(p.artist),
        relatedArtistId: idOf.get(p.related),
        kind: p.kind,
      }))
      .filter(
        (
          v,
        ): v is {
          artistId: string;
          relatedArtistId: string;
          kind: ArtistRelation;
        } =>
          !!v.artistId &&
          !!v.relatedArtistId &&
          v.artistId !== v.relatedArtistId,
      );
    if (!values.length) return 0;
    const inserted = await this.db
      .insert(artistRelations)
      .values(values)
      .onConflictDoNothing()
      .returning({ id: artistRelations.artistId });
    return inserted.length;
  }

  private async findArtist(
    tx: DbExecutor,
    d: PainterDetails,
  ): Promise<string | undefined> {
    const [byQid] = await tx
      .select({ id: artists.id })
      .from(artists)
      .where(eq(artists.wikidataId, d.qid));
    if (byQid) return byQid.id;
    const en = d.names.en;
    if (!en) return undefined;
    const [bySlug] = await tx
      .select({ id: artists.id, birthYear: artists.birthYear })
      .from(artists)
      .where(and(eq(artists.slug, slugify(en)), isNull(artists.wikidataId)));
    if (
      bySlug &&
      (bySlug.birthYear === null || bySlug.birthYear === (d.birthYear ?? null))
    )
      return bySlug.id;
    return undefined;
  }

  private async createArtist(
    tx: DbExecutor,
    d: PainterDetails,
  ): Promise<string> {
    const base = slugify(
      d.names.en ?? Object.values(d.names).find(Boolean) ?? '',
      d.qid.toLowerCase(),
    );
    for (const slug of [base, `${base}-${d.qid.toLowerCase()}`]) {
      const [row] = await tx
        .insert(artists)
        .values({ slug })
        .onConflictDoNothing()
        .returning({ id: artists.id });
      if (row) return row.id;
    }
    throw new Error(`Artist slug "${base}" is taken`);
  }

  private async updateFacts(
    tx: DbExecutor,
    id: string,
    d: PainterDetails,
    rank: PainterRank | undefined,
  ): Promise<void> {
    const [current] = await tx.select().from(artists).where(eq(artists.id, id));
    if (!current) return;
    const set: Partial<typeof artists.$inferInsert> = {};
    if (current.wikidataId === null) set.wikidataId = d.qid;
    // Both years or the order check would trip on a half-filled pair.
    if (current.birthYear === null && current.deathYear === null) {
      const born = d.birthYear;
      const died = d.deathYear;
      if (born !== undefined && (died === undefined || died >= born)) {
        set.birthYear = born;
        if (died !== undefined) set.deathYear = died;
      } else if (born === undefined && died !== undefined) set.deathYear = died;
    }
    if (rank) {
      set[RANK_COLUMNS[rank.list ?? 'painters']] = rank.rank;
      set.popularity = rank.popularity;
    }
    if (Object.keys(set).length)
      await tx.update(artists).set(set).where(eq(artists.id, id));
  }

  /** Unlinks countries scraped from Wikidata that have no ISO code (Kingdom of France). */
  private async dropHistoricCountries(
    tx: DbExecutor,
    artistId: string,
  ): Promise<void> {
    await tx.delete(artistCountries).where(
      and(
        eq(artistCountries.ownerId, artistId),
        inArray(
          artistCountries.targetId,
          tx
            .select({ id: countries.id })
            .from(countries)
            .where(
              and(isNull(countries.isoCode), isNotNull(countries.wikidataId)),
            ),
        ),
      ),
    );
  }

  private async link(
    tx: DbExecutor,
    artistId: string,
    kind: TermTable,
    linkKind: TermLink,
    refs: PainterDetails['countries'],
  ): Promise<void> {
    const table = termLink(linkKind).link;
    for (const ref of refs) {
      const targetId = await this.terms.ensure(tx, kind, ref);
      await tx
        .insert(table)
        .values({ ownerId: artistId, targetId })
        .onConflictDoNothing();
    }
  }

  private async attachPortrait(
    artistId: string,
    d: PainterDetails,
  ): Promise<void> {
    const [has] = await this.db
      .select({ id: artistImages.imageId })
      .from(artistImages)
      .where(eq(artistImages.artistId, artistId))
      .limit(1);
    if (has) return;
    const portrait = d.portrait!;
    try {
      const { image } = await this.images.enqueueImport(portrait.url, {
        rights: {
          license: portrait.license,
          credit: portrait.credit,
          sourcePageUrl: portrait.pageUrl,
        },
      });
      await this.db
        .insert(artistImages)
        .values({ artistId, imageId: image.id, position: 0 })
        .onConflictDoNothing();
    } catch (error) {
      this.logger.warn(
        `Portrait of ${d.qid} not queued: ${(error as Error).message}`,
      );
    }
  }
}
