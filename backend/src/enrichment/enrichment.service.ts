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
  museums,
  musicTrackArtists,
  musicTrackTranslations,
  novelArtists,
  novelTranslations,
  paintingArtists,
  paintingKeywords,
  paintingMoods,
  paintings,
  paintingSources,
  paintingStyles,
  paintingTranslations,
  poemArtists,
  poemTranslations,
  professions,
  styles,
} from '../db/schema/index.js';
import type { Env } from '../config/env.js';
import { CatalogLocales } from '../scraping/catalog-locales.js';
import { TermsWriter } from '../scraping/ingest/terms.writer.js';
import { PUBLIC_DISK } from '../storage/storage.config.js';
import type {
  ArtistEnrichment,
  EnrichmentKind,
  PaintingEnrichment,
  SkipEnrichment,
} from './enrichment.schemas.js';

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
}

/** A slug and its English name, for the lists Claude chooses from. */
export interface Choice {
  slug: string;
  en: string;
}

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

export interface PaintingToEnrich {
  id: string;
  slug: string;
  wikidataId: string | null;
  titles: Texts;
  descriptions: Texts;
  media: Texts;
  years: { from: number; to: number; circa: boolean } | null;
  widthCm: number | null;
  heightCm: number | null;
  museum: string | null;
  inventoryNumber: string | null;
  artists: {
    name: string;
    birthYear: number | null;
    deathYear: number | null;
  }[];
  styles: string[];
  moods: string[];
  keywords: { en: string; weight: number }[];
  sources: { source: string; url: string | null }[];
  credit: string | null;
  locales: string[];
  vocabulary: { styles: Choice[]; moods: Choice[] };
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
    return {
      artists: { ...people.rows[0]! },
      paintings: { ...works.rows[0]! },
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
        const targetId = await this.terms.ensure(tx, 'keywords', {
          names: inLocales(names, locales) as { en: string },
        });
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
      await tx
        .insert(enrichments)
        .values({ artistId: input.id, agent: AGENT, payload: input });
      await tx
        .insert(artistSources)
        .values({ ownerId: input.id, source: AGENT, externalId: input.id })
        .onConflictDoUpdate({
          target: [artistSources.source, artistSources.externalId],
          set: { fetchedAt: sql`now()` },
        });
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
    const claimed = await this.db.execute<{ id: string }>(sql`
      UPDATE ${paintings} SET enrich_claimed_until = now() + make_interval(mins => ${CLAIM_MINUTES})
      WHERE ${paintings.id} = (
        SELECT p.id FROM ${paintings} p
        JOIN ${imageUploads} ON ${imageUploads.id} = p.image_id
        WHERE p.enriched_at IS NULL AND p.enrich_skipped_reason IS NULL
          AND (p.enrich_claimed_until IS NULL OR p.enrich_claimed_until < now())
          AND ${imageReady()}
        ORDER BY
          (SELECT min(a.top_rank) FROM ${paintingArtists} pa
            JOIN ${artists} a ON a.id = pa.artist_id WHERE pa.painting_id = p.id) ASC NULLS LAST,
          (SELECT count(*) FROM ${paintingSources} s WHERE s.painting_id = p.id) DESC,
          p.id
        LIMIT 1 FOR UPDATE OF p SKIP LOCKED)
      RETURNING ${paintings.id}`);
    const id = claimed.rows[0]?.id;
    if (!id) return undefined;
    const painting = await this.painting(id);
    return { painting, image: await this.imageOf(id) };
  }

  /** A painting's facts, as the enrichment prompt shows them. */
  async painting(id: string): Promise<PaintingToEnrich> {
    const [row] = await this.db
      .select({
        p: paintings,
        museum: museums.names,
        credit: imageUploads.credit,
      })
      .from(paintings)
      .leftJoin(museums, eq(museums.id, paintings.museumId))
      .leftJoin(imageUploads, eq(imageUploads.id, paintings.imageId))
      .where(eq(paintings.id, id));
    if (!row) throw new NotFoundException(`No painting ${id}`);
    const p = row.p;
    const [texts, credited, styleRows, moodRows, keywordRows, sourceRows] =
      await Promise.all([
        this.db
          .select()
          .from(paintingTranslations)
          .where(eq(paintingTranslations.ownerId, id)),
        this.db
          .select({
            name: artistTranslations.name,
            birthYear: artists.birthYear,
            deathYear: artists.deathYear,
          })
          .from(paintingArtists)
          .innerJoin(artists, eq(artists.id, paintingArtists.artistId))
          .leftJoin(
            artistTranslations,
            and(
              eq(artistTranslations.ownerId, artists.id),
              eq(artistTranslations.locale, 'en'),
            ),
          )
          .where(eq(paintingArtists.workId, id))
          .orderBy(asc(paintingArtists.position)),
        this.slugsOf(styles, paintingStyles, id),
        this.slugsOf(moods, paintingMoods, id),
        this.db
          .select({ names: keywords.names, weight: paintingKeywords.weight })
          .from(paintingKeywords)
          .innerJoin(keywords, eq(keywords.id, paintingKeywords.targetId))
          .where(eq(paintingKeywords.ownerId, id)),
        this.db
          .select({ source: paintingSources.source, url: paintingSources.url })
          .from(paintingSources)
          .where(eq(paintingSources.ownerId, id)),
      ]);
    const byLocale = (field: 'name' | 'description' | 'medium') =>
      Object.fromEntries(
        texts.filter((t) => t[field]).map((t) => [t.locale, t[field]!]),
      );
    return {
      id,
      slug: p.slug,
      wikidataId: p.wikidataId,
      titles: byLocale('name'),
      descriptions: byLocale('description'),
      media: byLocale('medium'),
      years:
        p.yearFrom !== null && p.yearTo !== null
          ? { from: p.yearFrom, to: p.yearTo, circa: p.yearCirca }
          : null,
      widthCm: p.widthCm,
      heightCm: p.heightCm,
      museum: row.museum?.en ?? null,
      inventoryNumber: p.inventoryNumber,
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
      credit: row.credit,
      locales: await this.writeLocales(),
      vocabulary: {
        styles: await this.choices(styles),
        moods: await this.choices(moods),
      },
    };
  }

  /** The painting's 800 px thumbnail as JPEG, or undefined when it can't be read. */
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

  async savePainting(input: PaintingEnrichment): Promise<SaveResult> {
    const result: SaveResult = { saved: [], ignored: [] };
    const locales = new Set(await this.writeLocales());
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ yearFrom: paintings.yearFrom })
        .from(paintings)
        .where(eq(paintings.id, input.id))
        .for('update');
      if (!row) throw new NotFoundException(`No painting ${input.id}`);

      await this.writeTexts(
        tx,
        'painting',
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
        paintingStyles,
        input.id,
        input.styles,
        'styles',
        result,
      );
      await this.linkChoices(
        tx,
        moods,
        paintingMoods,
        input.id,
        input.moods,
        'moods',
        result,
      );
      for (const k of input.keywords ?? []) {
        const targetId = await this.terms.ensure(tx, 'keywords', {
          names: inLocales(k.names, locales) as { en: string },
        });
        // A weight a source gave stays: sources describe the painting, the model guesses.
        await tx
          .insert(paintingKeywords)
          .values({ ownerId: input.id, targetId, weight: k.weight })
          .onConflictDoNothing();
      }
      if (input.keywords?.length)
        result.saved.push(`${input.keywords.length} keywords`);

      await tx
        .update(paintings)
        .set({ ...years, enrichedAt: new Date(), enrichClaimedUntil: null })
        .where(eq(paintings.id, input.id));
      await tx
        .insert(enrichments)
        .values({ paintingId: input.id, agent: AGENT, payload: input });
      await tx
        .insert(paintingSources)
        .values({ ownerId: input.id, source: AGENT, externalId: input.id })
        .onConflictDoUpdate({
          target: [paintingSources.source, paintingSources.externalId],
          set: { fetchedAt: sql`now()` },
        });
    });
    return result;
  }

  /** Marks an item Claude can't enrich: it isn't offered again until the reason is cleared. */
  async skip({ kind, id, reason }: SkipEnrichment): Promise<void> {
    const table = kind === 'artist' ? artists : paintings;
    const updated = await this.db
      .update(table)
      .set({ enrichSkippedReason: reason, enrichClaimedUntil: null })
      .where(eq(table.id, id))
      .returning({ id: table.id });
    if (!updated.length) throw new NotFoundException(`No ${kind} ${id}`);
  }

  /** Offers the skipped items of a kind again; returns how many. */
  async unskip(kind: EnrichmentKind): Promise<number> {
    const table = kind === 'artist' ? artists : paintings;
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
    // The two tables differ only in the long text's column: biography or description.
    const table = (
      kind === 'artist' ? artistTranslations : paintingTranslations
    ) as typeof artistTranslations;
    const textColumn = kind === 'artist' ? 'biography' : 'description';
    const textKey = kind === 'artist' ? 'biographies' : 'descriptions';
    const nameKey = kind === 'artist' ? 'names' : 'titles';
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
          .values({ ownerId: id, locale, name } as never)
          .onConflictDoNothing();
        have.set(locale, { name, [textColumn]: null });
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
    const owner =
      kind === 'artist' ? enrichments.artistId : enrichments.paintingId;
    const rows = await tx
      .select({ texts: sql<Texts | null>`${enrichments.payload} -> ${key}` })
      .from(enrichments)
      .where(eq(owner, id));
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
      .select({ slug: lookup.slug, names: lookup.names })
      .from(lookup)
      .orderBy(asc(lookup.slug));
    return rows.map((r) => ({ slug: r.slug, en: r.names.en }));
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
