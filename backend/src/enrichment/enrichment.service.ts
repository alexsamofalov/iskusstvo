import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import { and, asc, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import sharp from 'sharp';
import { DRIZZLE, type Database, type DbExecutor } from '../db/db.module.js';
import {
  artistCountries,
  artistKeywords,
  artistProfessions,
  artists,
  artistSources,
  artistStyles,
  artistTranslations,
  countries,
  enrichments,
  imageUploads,
  keywords,
  link,
  moods,
  audioUploads,
  museums,
  musicAlbumTranslations,
  musicGenres,
  musicTrackArtists,
  musicTrackGenres,
  musicTracks,
  musicTrackTranslations,
  novelArtists,
  novelTranslations,
  paintingArtists,
  paintings,
  paintingTranslations,
  poemArtists,
  poemTexts,
  poemTranslations,
  professions,
  styles,
} from '../db/schema/index.js';
import type { Env } from '../config/env.js';
import { CatalogLocales } from '../scraping/catalog-locales.js';
import { TermsWriter } from '../scraping/ingest/terms.writer.js';
import { slugify } from '../scraping/slug.js';
import { PUBLIC_DISK } from '../storage/storage.config.js';
import type {
  ArtistEnrichment,
  EnrichmentKind,
  PaintingEnrichment,
  SkipEnrichment,
  WorkEnrichment,
  WorkKind,
} from './enrichment.schemas.js';
import {
  textTables,
  workTables,
  type WorkTables,
} from './enrichment.targets.js';

/** How long a claimed item stays with the run that took it. */
export const CLAIM_MINUTES = 10;
/** Who writes the enrichments: recorded in `enrichments.agent` and as a source. */
export const AGENT = 'claude';
/**
 * A biography or description shorter than this is a label, not a text: Wikidata's
 * descriptions ("Dutch painter (1853–1890)", "painting by Vincent van Gogh"). Enrichment may
 * replace it; a longer one a person or a museum wrote, it never does.
 */
export const STUB_CHARS = 150;
/** How much of a poem's text a run reads: enough to know it, not a whole epic. */
const POEM_CHARS = 4000;
/** The field of `enrichments` that points at each kind's item. */
const OWNER_FIELD = {
  artist: 'artistId',
  painting: 'paintingId',
  novel: 'novelId',
  poem: 'poemId',
  track: 'trackId',
} as const satisfies Record<
  EnrichmentKind,
  keyof typeof enrichments.$inferInsert
>;
/** The image Claude looks at: the 800 px thumbnail as JPEG (the model doesn't read AVIF). */
const IMAGE_WIDTH = 800;

type Texts = Partial<Record<string, string>>;

export interface Counts {
  toDo: number;
  enriched: number;
  claimed: number;
  skipped: number;
}

export interface EnrichmentStatus {
  artists: Counts;
  paintings: Counts & { waitingForImage: number };
  novels: Counts;
  poems: Counts;
  tracks: Counts;
}

/**
 * The slugs Claude chooses from. Slugs only: they read as English ("high-renaissance"), and with
 * their names the hundreds of styles and professions made the facts too large to show inline.
 */
export type Choice = string;

export interface ArtistToEnrich {
  id: string;
  slug: string;
  wikidataId: string | null;
  /** Rank among painters, composers and writers; null where they aren't one. */
  ranks: {
    painter: number | null;
    composer: number | null;
    writer: number | null;
  };
  birthYear: number | null;
  deathYear: number | null;
  names: Texts;
  biographies: Texts;
  countries: { iso: string | null; en: string }[];
  styles: string[];
  professions: string[];
  keywords: string[];
  sources: { source: string; url: string | null }[];
  /** Some of their works in the catalog, by English title. */
  works: {
    paintings: string[];
    music: string[];
    novels: string[];
    poems: string[];
  };
  locales: string[];
  vocabulary: { styles: Choice[]; professions: Choice[] };
}

/** What the enrichment prompt shows of any work. */
export interface WorkToEnrich {
  id: string;
  slug: string;
  wikidataId: string | null;
  titles: Texts;
  descriptions: Texts;
  years: { from: number; to: number; circa: boolean } | null;
  artists: {
    name: string;
    birthYear: number | null;
    deathYear: number | null;
  }[];
  styles: string[];
  moods: string[];
  keywords: { en: string; weight: number }[];
  sources: { source: string; url: string | null }[];
  /** A novel's or poem's: the ISO code of the language it was written in. */
  originalLanguage?: string;
  /** A poem's text: English if the catalog has it, else the original (the start of a long one). */
  text?: { language: string; text: string };
  /** A piece of music's album, genres and length. */
  album?: string | null;
  genres?: string[];
  durationSeconds?: number | null;
  locales: string[];
  vocabulary: { styles: Choice[]; moods: Choice[] };
}

export interface PaintingToEnrich extends WorkToEnrich {
  media: Texts;
  widthCm: number | null;
  heightCm: number | null;
  museum: string | null;
  inventoryNumber: string | null;
  credit: string | null;
}

/** What a save wrote, and what it left alone and why: Claude reads both. */
export interface SaveResult {
  saved: string[];
  ignored: string[];
}

/**
 * AI enrichment of artists (painters, composers, writers) and paintings: hands out the next item to a run (a lease, so
 * parallel runs never take the same one), and saves what the run sends. A save only adds: a
 * biography or description is written where there is none, only a one-line label (Wikidata's
 * "painting by Vincent van Gogh"), or one written by AI too; names and titles only fill missing languages; years only when unknown. Styles,
 * professions and moods must be ones the catalog has; keywords are created. Every save is
 * kept in `enrichments`, and the item gets a `claude` source.
 */
@Injectable()
export class EnrichmentService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly terms: TermsWriter,
    private readonly locales: CatalogLocales,
    @InjectDisk(PUBLIC_DISK) private readonly disk: StorageDisk,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** The catalog languages AI writes in: ENRICH_LOCALES (English by default). */
  async writeLocales(): Promise<string[]> {
    const wanted = this.config.get('ENRICH_LOCALES', { infer: true });
    return (await this.locales.list()).filter((l) => wanted.includes(l));
  }

  async status(): Promise<EnrichmentStatus> {
    const counts = (
      enriched: unknown,
      skipped: unknown,
      claimed: unknown,
    ) => sql`
      count(*) FILTER (WHERE ${enriched} IS NULL AND ${skipped} IS NULL)::int AS "toDo",
      count(*) FILTER (WHERE ${enriched} IS NOT NULL)::int AS "enriched",
      count(*) FILTER (WHERE ${enriched} IS NULL AND ${claimed} > now())::int AS "claimed",
      count(*) FILTER (WHERE ${skipped} IS NOT NULL)::int AS "skipped"`;
    const people = await this.db.execute<Counts & Record<string, unknown>>(sql`
      SELECT ${counts(artists.enrichedAt, artists.enrichSkippedReason, artists.enrichClaimedUntil)}
      FROM ${artists} WHERE ${isArtistToEnrich(sql`${artists.id}`)}`);
    const works = await this.db.execute<
      Counts & { waitingForImage: number } & Record<string, unknown>
    >(sql`
      SELECT ${counts(paintings.enrichedAt, paintings.enrichSkippedReason, paintings.enrichClaimedUntil)},
        count(*) FILTER (WHERE ${paintings.enrichedAt} IS NULL AND ${paintings.enrichSkippedReason} IS NULL
          AND NOT ${imageReady()})::int AS "waitingForImage"
      FROM ${paintings} LEFT JOIN ${imageUploads} ON ${imageUploads.id} = ${paintings.imageId}`);
    const plain = async (kind: Exclude<WorkKind, 'painting'>) => {
      const { table } = workTables(kind);
      const rows = await this.db.execute<Counts & Record<string, unknown>>(
        sql`SELECT ${counts(table.enrichedAt, table.enrichSkippedReason, table.enrichClaimedUntil)} FROM ${table}`,
      );
      return { ...rows.rows[0]! };
    };
    return {
      artists: { ...people.rows[0]! },
      paintings: { ...works.rows[0]! },
      novels: await plain('novel'),
      poems: await plain('poem'),
      tracks: await plain('track'),
    };
  }

  /**
   * Claims the best-ranked artist not yet enriched (painter, composer or writer, by their best
   * rank, then by popularity); undefined when none is left.
   */
  async nextArtist(): Promise<ArtistToEnrich | undefined> {
    const claimed = await this.db.execute<{ id: string }>(sql`
      UPDATE ${artists} SET enrich_claimed_until = now() + make_interval(mins => ${CLAIM_MINUTES})
      WHERE ${artists.id} = (
        SELECT a.id FROM ${artists} a
        WHERE a.enriched_at IS NULL AND a.enrich_skipped_reason IS NULL
          AND (a.enrich_claimed_until IS NULL OR a.enrich_claimed_until < now())
          AND ${isArtistToEnrich(sql`a.id`)}
        ORDER BY LEAST(a.top_rank, a.composer_rank, a.writer_rank) ASC NULLS LAST,
          a.popularity DESC NULLS LAST, a.id
        LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING ${artists.id}`);
    const id = claimed.rows[0]?.id;
    return id ? this.artist(id) : undefined;
  }

  /** An artist's facts, as the enrichment prompt shows them. */
  async artist(id: string): Promise<ArtistToEnrich> {
    const [row] = await this.db
      .select()
      .from(artists)
      .where(eq(artists.id, id));
    if (!row) throw new NotFoundException(`No artist ${id}`);
    const [
      texts,
      countryRows,
      styleRows,
      professionRows,
      keywordRows,
      sourceRows,
      paintingTitles,
      music,
      novelTitles,
      poemTitles,
    ] = await Promise.all([
      this.db
        .select()
        .from(artistTranslations)
        .where(eq(artistTranslations.ownerId, id)),
      this.db
        .select({ iso: countries.isoCode, names: countries.names })
        .from(artistCountries)
        .innerJoin(countries, eq(countries.id, artistCountries.targetId))
        .where(eq(artistCountries.ownerId, id)),
      this.slugsOf(styles, artistStyles, id),
      this.slugsOf(professions, artistProfessions, id),
      this.db
        .select({ names: keywords.names })
        .from(artistKeywords)
        .innerJoin(keywords, eq(keywords.id, artistKeywords.targetId))
        .where(eq(artistKeywords.ownerId, id)),
      this.db
        .select({ source: artistSources.source, url: artistSources.url })
        .from(artistSources)
        .where(eq(artistSources.ownerId, id)),
      this.titlesOf(
        paintingArtists,
        paintingTranslations,
        paintingTranslations.name,
        id,
      ),
      this.titlesOf(
        musicTrackArtists,
        musicTrackTranslations,
        musicTrackTranslations.title,
        id,
      ),
      this.titlesOf(
        novelArtists,
        novelTranslations,
        novelTranslations.title,
        id,
      ),
      this.titlesOf(poemArtists, poemTranslations, poemTranslations.title, id),
    ]);
    return {
      id,
      slug: row.slug,
      wikidataId: row.wikidataId,
      ranks: {
        painter: row.topRank,
        composer: row.composerRank,
        writer: row.writerRank,
      },
      birthYear: row.birthYear,
      deathYear: row.deathYear,
      names: Object.fromEntries(texts.map((t) => [t.locale, t.name])),
      biographies: Object.fromEntries(
        texts.filter((t) => t.biography).map((t) => [t.locale, t.biography!]),
      ),
      countries: countryRows.map((c) => ({ iso: c.iso, en: c.names.en })),
      styles: styleRows,
      professions: professionRows,
      keywords: keywordRows.map((k) => k.names.en),
      sources: sourceRows,
      works: {
        paintings: paintingTitles,
        music,
        novels: novelTitles,
        poems: poemTitles,
      },
      locales: await this.writeLocales(),
      vocabulary: {
        styles: await this.choices(styles),
        professions: await this.choices(professions),
      },
    };
  }

  /** Up to 15 English titles of an artist's works of one kind. */
  private async titlesOf(
    credits: PgTable & { workId: PgColumn; artistId: PgColumn },
    translations: PgTable & { ownerId: PgColumn; locale: PgColumn },
    title: PgColumn,
    artistId: string,
  ): Promise<string[]> {
    const rows = await this.db
      .select({ title })
      .from(credits)
      .innerJoin(
        translations,
        and(
          eq(translations.ownerId, credits.workId),
          eq(translations.locale, 'en'),
        ),
      )
      .where(eq(credits.artistId, artistId))
      .limit(15);
    return rows.map((r) => r.title as string);
  }

  async saveArtist(input: ArtistEnrichment): Promise<SaveResult> {
    const result: SaveResult = { saved: [], ignored: [] };
    const locales = new Set(await this.writeLocales());
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ birthYear: artists.birthYear, deathYear: artists.deathYear })
        .from(artists)
        .where(eq(artists.id, input.id))
        .for('update');
      if (!row) throw new NotFoundException(`No artist ${input.id}`);

      await this.writeTexts(
        tx,
        'artist',
        input.id,
        input.names,
        input.biographies,
        locales,
        result,
      );

      let years: { birthYear?: number; deathYear?: number } = {};
      for (const key of ['birthYear', 'deathYear'] as const) {
        if (input[key] === undefined) continue;
        if (row[key] === null) years[key] = input[key];
        else result.ignored.push(`${key}: the catalog has one`);
      }
      const birth = years.birthYear ?? row.birthYear;
      const death = years.deathYear ?? row.deathYear;
      if (birth !== null && death !== null && death < birth) {
        result.ignored.push('years: death before birth');
        years = {};
      } else if (Object.keys(years).length)
        result.saved.push(`years ${JSON.stringify(years)}`);

      await this.linkChoices(
        tx,
        styles,
        artistStyles,
        input.id,
        input.styles,
        'styles',
        result,
      );
      await this.linkChoices(
        tx,
        professions,
        artistProfessions,
        input.id,
        input.professions,
        'professions',
        result,
      );
      for (const iso of input.countries ?? []) {
        const names = countryNames(iso, new Set(await this.locales.list()));
        if (!names) {
          result.ignored.push(`country ${iso}: not a country code`);
          continue;
        }
        const targetId = await this.terms.ensure(tx, 'countries', {
          isoCode: iso,
          names,
        });
        await tx
          .insert(artistCountries)
          .values({ ownerId: input.id, targetId })
          .onConflictDoNothing();
      }
      if (input.countries?.length)
        result.saved.push(`countries ${input.countries.join(', ')}`);
      for (const names of input.keywords ?? []) {
        const targetId = await this.keywordFor(
          tx,
          artistKeywords,
          input.id,
          inLocales(names, locales) as { en: string },
        );
        await tx
          .insert(artistKeywords)
          .values({ ownerId: input.id, targetId })
          .onConflictDoNothing();
      }
      if (input.keywords?.length)
        result.saved.push(`${input.keywords.length} keywords`);

      await tx
        .update(artists)
        .set({ ...years, enrichedAt: new Date(), enrichClaimedUntil: null })
        .where(eq(artists.id, input.id));
      await this.record(tx, 'artist', input.id, input);
    });
    return result;
  }

  /**
   * Claims the next painting: one with its image ready, by its painter's rank and then by how
   * many sources know it. Undefined when none is left.
   */
  async nextPainting(): Promise<
    { painting: PaintingToEnrich; image?: Buffer } | undefined
  > {
    const id = await this.claimWork(
      'painting',
      sql`JOIN ${imageUploads} ON ${imageUploads.id} = w.image_id`,
      imageReady(),
    );
    if (!id) return undefined;
    const painting = await this.painting(id);
    return { painting, image: await this.imageOf(id) };
  }

  /**
   * Claims the next novel, poem or piece of music: by its author's or composer's rank, then by
   * how many sources know it. Undefined when none is left.
   */
  async nextWork(
    kind: Exclude<WorkKind, 'painting'>,
  ): Promise<WorkToEnrich | undefined> {
    const id = await this.claimWork(kind);
    return id ? this.work(kind, id) : undefined;
  }

  private async claimWork(
    kind: WorkKind,
    join: SQL = sql``,
    where: SQL = sql`TRUE`,
  ): Promise<string | undefined> {
    const t = workTables(kind);
    const claimed = await this.db.execute<{ id: string }>(sql`
      UPDATE ${t.table} SET enrich_claimed_until = now() + make_interval(mins => ${CLAIM_MINUTES})
      WHERE ${t.table.id} = (
        SELECT w.id FROM ${t.table} w ${join}
        WHERE w.enriched_at IS NULL AND w.enrich_skipped_reason IS NULL
          AND (w.enrich_claimed_until IS NULL OR w.enrich_claimed_until < now())
          AND ${where}
        ORDER BY
          (SELECT min(${sql.raw(`a.${t.rank}`)}) FROM ${t.credits}
            JOIN ${artists} a ON a.id = ${t.credits.artistId}
            WHERE ${t.credits.workId} = w.id) ASC NULLS LAST,
          (SELECT count(*) FROM ${t.sources} WHERE ${t.sources.ownerId} = w.id) DESC,
          w.id
        LIMIT 1 FOR UPDATE OF w SKIP LOCKED)
      RETURNING ${t.table.id}`);
    return claimed.rows[0]?.id;
  }

  /** A painting's facts, as the enrichment prompt shows them. */
  async painting(id: string): Promise<PaintingToEnrich> {
    const [row] = await this.db
      .select({
        p: paintings,
        museum: museums.names,
        credit: imageUploads.credit,
        media: sql<Texts>`(SELECT coalesce(jsonb_object_agg(t.locale, t.medium)
          FILTER (WHERE t.medium IS NOT NULL), '{}') FROM ${paintingTranslations} t
          WHERE t.painting_id = ${paintings.id})`,
      })
      .from(paintings)
      .leftJoin(museums, eq(museums.id, paintings.museumId))
      .leftJoin(imageUploads, eq(imageUploads.id, paintings.imageId))
      .where(eq(paintings.id, id));
    if (!row) throw new NotFoundException(`No painting ${id}`);
    const p = row.p;
    const common = await this.work('painting', id);
    return {
      ...common,
      media: row.media,
      widthCm: p.widthCm,
      heightCm: p.heightCm,
      museum: row.museum?.en ?? null,
      inventoryNumber: p.inventoryNumber,
      credit: row.credit,
    };
  }

  /** What every kind of work tells: titles, texts, years, artists, terms, sources. */
  async work(kind: WorkKind, id: string): Promise<WorkToEnrich> {
    const t = workTables(kind);
    const [row] = await this.db
      .select()
      .from(t.table)
      .where(eq(t.table.id, id));
    if (!row) throw new NotFoundException(`No ${kind} ${id}`);
    const w = row as typeof row & { languageCode?: string };
    const [texts, credited, styleRows, moodRows, keywordRows, sourceRows] =
      await Promise.all([
        this.db
          .select()
          .from(t.translations)
          .where(eq(t.translations.ownerId, id)),
        this.db
          .select({
            // The English name, else one in any language.
            name: sql<string | null>`(SELECT n.name FROM ${artistTranslations} n
              WHERE n.artist_id = ${artists.id} ORDER BY n.locale <> 'en', n.locale LIMIT 1)`,
            birthYear: artists.birthYear,
            deathYear: artists.deathYear,
          })
          .from(t.credits)
          .innerJoin(artists, eq(artists.id, t.credits.artistId))
          .where(eq(t.credits.workId, id))
          .orderBy(asc(t.credits.position)),
        this.slugsOf(styles, t.styles, id),
        this.slugsOf(moods, t.moods, id),
        this.db
          .select({ names: keywords.names, weight: t.keywords.weight })
          .from(t.keywords)
          .innerJoin(keywords, eq(keywords.id, t.keywords.targetId))
          .where(eq(t.keywords.ownerId, id)),
        this.db
          .select({ source: t.sources.source, url: t.sources.url })
          .from(t.sources)
          .where(eq(t.sources.ownerId, id)),
      ]);
    const byLocale = (field: string) =>
      Object.fromEntries(
        texts
          .map((r) => [r.locale, (r as Record<string, unknown>)[field]])
          .filter(([, v]) => v),
      ) as Texts;
    return {
      id,
      slug: w.slug,
      wikidataId: 'wikidataId' in w ? (w.wikidataId as string | null) : null,
      titles: byLocale(t.nameColumn),
      descriptions: byLocale(t.textColumn),
      years:
        w.yearFrom !== null && w.yearTo !== null
          ? { from: w.yearFrom, to: w.yearTo, circa: w.yearCirca }
          : null,
      artists: credited.map((a) => ({
        name: a.name ?? 'unknown',
        birthYear: a.birthYear,
        deathYear: a.deathYear,
      })),
      styles: styleRows,
      moods: moodRows,
      keywords: keywordRows
        .map((k) => ({ en: k.names.en, weight: k.weight }))
        .sort((a, b) => b.weight - a.weight),
      sources: sourceRows,
      ...(await this.workDetails(kind, id, w.languageCode)),
      locales: await this.writeLocales(),
      vocabulary: {
        styles: await this.choices(styles),
        moods: await this.choices(moods),
      },
    };
  }

  /** What only some kinds tell: a text's language, a poem's text, a track's album and genres. */
  private async workDetails(
    kind: WorkKind,
    id: string,
    languageCode: string | undefined,
  ): Promise<Partial<WorkToEnrich>> {
    if (kind === 'novel') return { originalLanguage: languageCode };
    if (kind === 'poem') {
      const texts = await this.db
        .select({ language: poemTexts.languageCode, text: poemTexts.text })
        .from(poemTexts)
        .where(eq(poemTexts.poemId, id));
      const text =
        texts.find((t) => t.language === 'en') ??
        texts.find((t) => t.language === languageCode) ??
        texts[0];
      return {
        originalLanguage: languageCode,
        ...(text
          ? {
              text: {
                language: text.language,
                text:
                  text.text.length > POEM_CHARS
                    ? `${text.text.slice(0, POEM_CHARS)}…`
                    : text.text,
              },
            }
          : {}),
      };
    }
    if (kind === 'track') {
      const [row] = await this.db
        .select({
          album: musicAlbumTranslations.title,
          durationMs: audioUploads.durationMs,
        })
        .from(musicTracks)
        .leftJoin(
          musicAlbumTranslations,
          and(
            eq(musicAlbumTranslations.ownerId, musicTracks.albumId),
            eq(musicAlbumTranslations.locale, 'en'),
          ),
        )
        .leftJoin(audioUploads, eq(audioUploads.id, musicTracks.audioId))
        .where(eq(musicTracks.id, id));
      const genres = await this.db
        .select({ names: musicGenres.names })
        .from(musicTrackGenres)
        .innerJoin(musicGenres, eq(musicGenres.id, musicTrackGenres.targetId))
        .where(eq(musicTrackGenres.ownerId, id));
      return {
        album: row?.album ?? null,
        genres: genres.map((g) => g.names.en),
        durationSeconds: row?.durationMs
          ? Math.round(row.durationMs / 1000)
          : null,
      };
    }
    return {};
  }

  /** The painting's desktop picture as an 800 px JPEG, or undefined when it can't be read. */
  async imageOf(id: string): Promise<Buffer | undefined> {
    const [row] = await this.db
      .select({ key: imageUploads.desktopThumb })
      .from(paintings)
      .innerJoin(imageUploads, eq(imageUploads.id, paintings.imageId))
      .where(and(eq(paintings.id, id), isNotNull(imageUploads.desktopThumb)));
    if (!row?.key) return undefined;
    const avif = await this.disk.getBuffer(row.key);
    return sharp(avif)
      .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  }

  savePainting(input: PaintingEnrichment): Promise<SaveResult> {
    return this.saveWork('painting', input);
  }

  /** Saves what a run adds to a work of any kind. */
  async saveWork(kind: WorkKind, input: WorkEnrichment): Promise<SaveResult> {
    const t = workTables(kind);
    const result: SaveResult = { saved: [], ignored: [] };
    const locales = new Set(await this.writeLocales());
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ yearFrom: t.table.yearFrom })
        .from(t.table)
        .where(eq(t.table.id, input.id))
        .for('update');
      if (!row) throw new NotFoundException(`No ${kind} ${input.id}`);

      await this.writeTexts(
        tx,
        kind,
        input.id,
        input.titles,
        input.descriptions,
        locales,
        result,
      );

      const years =
        input.years && row.yearFrom === null
          ? {
              yearFrom: input.years.from,
              yearTo: input.years.to,
              yearCirca: input.years.circa,
            }
          : {};
      if (input.years && row.yearFrom !== null)
        result.ignored.push('years: the catalog has them already');
      else if (input.years) result.saved.push('years');

      await this.linkChoices(
        tx,
        styles,
        t.styles,
        input.id,
        input.styles,
        'styles',
        result,
      );
      await this.linkChoices(
        tx,
        moods,
        t.moods,
        input.id,
        input.moods,
        'moods',
        result,
      );
      await this.removeKeywords(
        tx,
        kind,
        input.id,
        input.removeKeywords,
        result,
      );
      for (const k of input.keywords ?? []) {
        const targetId = await this.keywordFor(
          tx,
          t.keywords,
          input.id,
          inLocales(k.names, locales) as { en: string },
        );
        // A weight a source gave stays: sources describe the work, the model guesses.
        await tx
          .insert(t.keywords)
          .values({ ownerId: input.id, targetId, weight: k.weight })
          .onConflictDoNothing();
      }
      if (input.keywords?.length)
        result.saved.push(`${input.keywords.length} keywords`);

      await tx
        .update(t.table)
        .set({ ...years, enrichedAt: new Date(), enrichClaimedUntil: null })
        .where(eq(t.table.id, input.id));
      await this.record(tx, kind, input.id, input);
    });
    return result;
  }

  /**
   * The keyword a save's name stands for. Names aren't unique: "Venus" is the planet and the
   * goddess, and a save looks a name up by slug, which finds one of them. A keyword the item
   * already has under that English name is the one meant (a source put the goddess on the
   * painting), so it's taken first.
   */
  private async keywordFor(
    tx: DbExecutor,
    link: typeof artistKeywords | WorkTables['keywords'],
    ownerId: string,
    names: { en: string },
  ): Promise<string> {
    const linked = await tx
      .select({ id: keywords.id, names: keywords.names })
      .from(link)
      .innerJoin(keywords, eq(keywords.id, link.targetId))
      .where(eq(link.ownerId, ownerId));
    const meant = linked.find(
      (k) => slugify(k.names?.en ?? '') === slugify(names.en),
    );
    return meant?.id ?? this.terms.ensure(tx, 'keywords', { names });
  }

  /**
   * Takes off keywords an earlier AI save of this item sent and the run now finds wrong. The
   * links don't say who made them, so a keyword counts as AI's when an earlier save sent it with
   * the weight the link has: a source's weight is never overwritten, so a source's keyword keeps
   * its own weight and stays.
   */
  private async removeKeywords(
    tx: DbExecutor,
    kind: WorkKind,
    id: string,
    names: string[] | undefined,
    result: SaveResult,
  ): Promise<void> {
    if (!names?.length) return;
    const t = workTables(kind);
    const sent = await tx
      .select({
        keywords: sql<
          { names: Texts; weight: number }[] | null
        >`${enrichments.payload} -> 'keywords'`,
      })
      .from(enrichments)
      .where(eq(t.enrichmentOwner, id));
    for (const name of names) {
      const weights = new Set(
        sent.flatMap((s) =>
          (s.keywords ?? [])
            .filter((k) => slugify(k.names?.en ?? '') === slugify(name))
            .map((k) => k.weight),
        ),
      );
      const [link] = await tx
        .select({ targetId: t.keywords.targetId, weight: t.keywords.weight })
        .from(t.keywords)
        .innerJoin(keywords, eq(keywords.id, t.keywords.targetId))
        .where(
          and(
            eq(t.keywords.ownerId, id),
            // By slug, as a save finds keywords: "still-life" is "still life".
            eq(keywords.slug, slugify(name)),
          ),
        );
      if (!link)
        result.ignored.push(`removeKeywords ${name}: not on this item`);
      else if (!weights.has(link.weight))
        result.ignored.push(
          `removeKeywords ${name}: a source gave it, it stays`,
        );
      else {
        await tx
          .delete(t.keywords)
          .where(
            and(
              eq(t.keywords.ownerId, id),
              eq(t.keywords.targetId, link.targetId),
            ),
          );
        result.saved.push(`removed keyword ${name}`);
      }
    }
  }

  /** Keeps the save in `enrichments`, and gives the item a `claude` source. */
  private async record(
    tx: DbExecutor,
    kind: EnrichmentKind,
    id: string,
    payload: object,
  ): Promise<void> {
    const t = textTables(kind);
    await tx.insert(enrichments).values({
      [OWNER_FIELD[kind]]: id,
      agent: AGENT,
      payload: payload as Record<string, unknown>,
    } as typeof enrichments.$inferInsert);
    await tx
      .insert(t.sources)
      .values({ ownerId: id, source: AGENT, externalId: id })
      .onConflictDoUpdate({
        target: [t.sources.source, t.sources.externalId],
        set: { fetchedAt: sql`now()` },
      });
  }

  /** Marks an item Claude can't enrich: it isn't offered again until the reason is cleared. */
  async skip({ kind, id, reason }: SkipEnrichment): Promise<void> {
    const { table } = textTables(kind);
    const updated = await this.db
      .update(table)
      .set({ enrichSkippedReason: reason, enrichClaimedUntil: null })
      .where(eq(table.id, id))
      .returning({ id: table.id });
    if (!updated.length) throw new NotFoundException(`No ${kind} ${id}`);
  }

  /** Offers the skipped items of a kind again; returns how many. */
  async unskip(kind: EnrichmentKind): Promise<number> {
    const { table } = textTables(kind);
    const rows = await this.db
      .update(table)
      .set({ enrichSkippedReason: null })
      .where(isNotNull(table.enrichSkippedReason))
      .returning({ id: table.id });
    return rows.length;
  }

  /**
   * Names fill only the languages missing; a long text (biography, description) is written
   * where there is none, only a label shorter than STUB_CHARS, or one written by AI (it is in an
   * earlier save). A text a person or a museum wrote stays.
   * A language without a name can't get a text: the row needs one.
   */
  private async writeTexts(
    tx: DbExecutor,
    kind: EnrichmentKind,
    id: string,
    names: Texts | undefined,
    texts: Texts | undefined,
    locales: Set<string>,
    result: SaveResult,
  ): Promise<void> {
    const {
      translations: table,
      nameColumn,
      textColumn,
      nameKey,
      textKey,
    } = textTables(kind);
    const rows = await tx.select().from(table).where(eq(table.ownerId, id));
    const have = new Map(
      rows.map((r) => [
        r.locale,
        r as unknown as Record<string, string | null>,
      ]),
    );
    const aiTexts = await this.aiTexts(tx, kind, id, textKey);

    for (const [locale, name] of Object.entries(names ?? {})) {
      if (!name) continue;
      if (!locales.has(locale))
        result.ignored.push(
          `${nameKey}.${locale}: not a language enrichment writes in`,
        );
      else if (have.has(locale))
        result.ignored.push(`${nameKey}.${locale}: the catalog has one`);
      else {
        await tx
          .insert(table)
          .values({ ownerId: id, locale, [nameColumn]: name } as never)
          .onConflictDoNothing();
        have.set(locale, { [nameColumn]: name, [textColumn]: null });
        result.saved.push(`${nameKey}.${locale}`);
      }
    }
    for (const [locale, text] of Object.entries(texts ?? {})) {
      if (!text) continue;
      const current = have.get(locale);
      if (!locales.has(locale))
        result.ignored.push(
          `${textKey}.${locale}: not a language enrichment writes in`,
        );
      else if (!current)
        result.ignored.push(
          `${textKey}.${locale}: no ${nameKey} in that language; send one too`,
        );
      else if (
        current[textColumn] &&
        current[textColumn].length >= STUB_CHARS &&
        !aiTexts.has(current[textColumn])
      )
        result.ignored.push(
          `${textKey}.${locale}: kept the one a person or source wrote`,
        );
      else {
        await tx
          .update(table)
          .set({ [textColumn]: text } as never)
          .where(and(eq(table.ownerId, id), eq(table.locale, locale)));
        result.saved.push(`${textKey}.${locale}`);
      }
    }
  }

  /** Every long text earlier AI saves wrote for this item. */
  private async aiTexts(
    tx: DbExecutor,
    kind: EnrichmentKind,
    id: string,
    key: string,
  ): Promise<Set<string>> {
    const rows = await tx
      .select({ texts: sql<Texts | null>`${enrichments.payload} -> ${key}` })
      .from(enrichments)
      .where(eq(textTables(kind).enrichmentOwner, id));
    return new Set(
      rows.flatMap((r) =>
        Object.values(r.texts ?? {}).filter((t): t is string => !!t),
      ),
    );
  }

  /** Links lookup rows by slug; unknown slugs are reported, never created. */
  private async linkChoices(
    tx: DbExecutor,
    lookup: typeof styles | typeof professions | typeof moods,
    linkTable: LinkTable,
    ownerId: string,
    slugs: string[] | undefined,
    what: string,
    result: SaveResult,
  ): Promise<void> {
    if (!slugs?.length) return;
    const table = linkTable as typeof artistStyles;
    const found = await tx
      .select({ id: lookup.id, slug: lookup.slug })
      .from(lookup)
      .where(inArray(lookup.slug, slugs));
    if (found.length)
      await tx
        .insert(table)
        .values(found.map((f) => ({ ownerId, targetId: f.id })))
        .onConflictDoNothing();
    const unknown = slugs.filter((s) => !found.some((f) => f.slug === s));
    if (found.length)
      result.saved.push(`${what} ${found.map((f) => f.slug).join(', ')}`);
    if (unknown.length)
      result.ignored.push(
        `${what} not in the vocabulary: ${unknown.join(', ')}`,
      );
  }

  private async slugsOf(
    lookup: typeof styles | typeof professions | typeof moods,
    linkTable: LinkTable,
    ownerId: string,
  ): Promise<string[]> {
    const table = linkTable as typeof artistStyles;
    const rows = await this.db
      .select({ slug: lookup.slug })
      .from(table)
      .innerJoin(lookup, eq(lookup.id, table.targetId))
      .where(eq(table.ownerId, ownerId));
    return rows.map((r) => r.slug);
  }

  private async choices(
    lookup: typeof styles | typeof professions | typeof moods,
  ): Promise<Choice[]> {
    const rows = await this.db
      .select({ slug: lookup.slug })
      .from(lookup)
      .orderBy(asc(lookup.slug));
    return rows.map((r) => r.slug);
  }
}

/** A plain link table (owner → lookup row), whatever its name. */
type LinkTable = ReturnType<typeof link<string>>;

/**
 * Artists the enrichment is for: ranked painters, composers and writers, and anyone credited
 * with a painting, a piece of music, a novel or a poem.
 */
const isArtistToEnrich = (id: SQL) => sql`(
  EXISTS (SELECT 1 FROM ${artists} r WHERE r.id = ${id}
    AND (r.top_rank IS NOT NULL OR r.composer_rank IS NOT NULL OR r.writer_rank IS NOT NULL))
  OR EXISTS (SELECT 1 FROM ${paintingArtists} c WHERE c.artist_id = ${id})
  OR EXISTS (SELECT 1 FROM ${musicTrackArtists} c WHERE c.artist_id = ${id})
  OR EXISTS (SELECT 1 FROM ${novelArtists} c WHERE c.artist_id = ${id})
  OR EXISTS (SELECT 1 FROM ${poemArtists} c WHERE c.artist_id = ${id}))`;

/** The painting's image is there to look at. */
const imageReady = () =>
  sql`(${imageUploads.status} = 'ready' AND ${imageUploads.desktopThumb} IS NOT NULL)`;

/** Only the catalog's languages. */
function inLocales(names: Texts, locales: Set<string>): Texts {
  return Object.fromEntries(
    Object.entries(names).filter(([l, n]) => n && locales.has(l)),
  );
}

/** A country's names from its ISO code, in the catalog's languages; undefined for a bad code. */
export function countryNames(
  iso: string,
  locales: Set<string>,
): { en: string } | undefined {
  const name = (locale: string) => {
    try {
      const n = new Intl.DisplayNames([locale], { type: 'region' }).of(iso);
      return n && n !== iso && n !== 'Unknown Region' ? n : undefined;
    } catch {
      return undefined;
    }
  };
  const en = name('en');
  if (!en || iso === 'SU' || iso === 'ZZ') return undefined;
  return {
    en,
    ...Object.fromEntries(
      [...locales].map((l) => [l, name(l)]).filter(([, n]) => n),
    ),
  } as { en: string };
}
