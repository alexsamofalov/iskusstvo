import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { DRIZZLE, type Database, type DbExecutor } from '../../db/db.module.js';
import {
  artists,
  IMAGE_LICENSES,
  languages,
  paintingArtists,
  paintingKeywords,
  paintings,
  paintingSources,
  paintingStyles,
  paintingTranslations,
  KEYWORD_WEIGHT,
} from '../../db/schema/index.js';
import { ImagesService } from '../../images/images.service.js';
import { isUniqueViolation } from '../../images/images.repository.js';
import type { PainterRef, ScrapedPainting, SourceRecord } from '../scraped.js';
import { slugify } from '../slug.js';
import { TermsWriter } from './terms.writer.js';

export interface IngestResult {
  paintingId: string;
  /** A new painting row (not merged into one we had). */
  created: boolean;
  /** An image import was requested for it. */
  imageQueued: boolean;
}

const LANGUAGES_TTL_MS = 60_000;

/**
 * Merges what a source says about a painting into the catalog, in one transaction. Safe to
 * repeat: the same record always lands on the same painting, and nothing already there is
 * erased.
 *
 * - **Matching:** by Wikidata id, else by any of its source records (its own, and the ids
 *   other sources gave for it: Wikidata knows the Met's object id). New otherwise.
 * - **Facts:** filled when empty. An authoritative source (the museum that keeps it) also
 *   overwrites medium, size, museum and inventory number.
 * - **Texts:** titles add the locales a painting lacks; descriptions and media fill empty ones.
 * - **Links:** the painter is credited first; other artists only when we know them by
 *   Wikidata id. Styles and weighted keywords are created as needed (heaviest weight wins).
 * - **Image:** only a public-domain or CC0 image, and only when the painting has none.
 */
@Injectable()
export class PaintingIngestService {
  private readonly logger = new Logger(PaintingIngestService.name);
  private languageCodes?: { codes: Set<string>; at: number };

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly terms: TermsWriter,
    private readonly images: ImagesService,
  ) {}

  async ingest(
    painter: PainterRef,
    item: ScrapedPainting,
    authoritative: boolean,
  ): Promise<IngestResult> {
    const locales = await this.knownLocales();
    const { paintingId, created, imageId } = await this.db.transaction(
      async (tx) => {
        const found = await this.findPainting(tx, item);
        const id = found?.id ?? (await this.createPainting(tx, painter, item));
        await this.updateFacts(tx, id, item, authoritative);
        await this.writeTexts(tx, id, item, locales, authoritative);
        await this.writeCredits(tx, id, painter, item);
        await this.writeTerms(tx, id, item);
        await this.writeSources(tx, id, item);
        const [row] = await tx
          .select({ imageId: paintings.imageId })
          .from(paintings)
          .where(eq(paintings.id, id));
        return { paintingId: id, created: !found, imageId: row?.imageId };
      },
    );
    const imageQueued =
      !imageId && item.image ? await this.attachImage(paintingId, item) : false;
    return { paintingId, created, imageQueued };
  }

  private async knownLocales(): Promise<Set<string>> {
    const now = Date.now();
    if (!this.languageCodes || now - this.languageCodes.at > LANGUAGES_TTL_MS) {
      const rows = await this.db
        .select({ code: languages.code })
        .from(languages)
        .where(eq(languages.isLocale, true));
      this.languageCodes = { codes: new Set(rows.map((r) => r.code)), at: now };
    }
    return this.languageCodes.codes;
  }

  private async findPainting(
    tx: DbExecutor,
    item: ScrapedPainting,
  ): Promise<{ id: string } | undefined> {
    if (item.wikidataId) {
      const [row] = await tx
        .select({ id: paintings.id })
        .from(paintings)
        .where(eq(paintings.wikidataId, item.wikidataId));
      if (row) return row;
    }
    const records = [item.record, ...(item.sameAs ?? [])];
    const [row] = await tx
      .select({ id: paintingSources.ownerId })
      .from(paintingSources)
      .where(
        or(
          ...records.map((r) =>
            and(
              eq(paintingSources.source, r.source),
              eq(paintingSources.externalId, r.externalId),
            ),
          ),
        ),
      )
      .limit(1);
    return row;
  }

  private async createPainting(
    tx: DbExecutor,
    painter: PainterRef,
    item: ScrapedPainting,
  ): Promise<string> {
    const title =
      item.titles.en ?? Object.values(item.titles).find(Boolean) ?? 'untitled';
    const distinct = slugify(
      item.wikidataId ?? `${item.record.source}-${item.record.externalId}`,
    );
    const base =
      `${slugify(title, 'painting').slice(0, 60)}-${painter.slug}`.slice(
        0,
        100,
      );
    for (const slug of [base, `${base}-${distinct}`]) {
      const [row] = await tx
        .insert(paintings)
        .values({ slug })
        .onConflictDoNothing()
        .returning({ id: paintings.id });
      if (row) return row.id;
    }
    throw new Error(`Painting slug "${base}-${distinct}" is taken`);
  }

  private async updateFacts(
    tx: DbExecutor,
    id: string,
    item: ScrapedPainting,
    authoritative: boolean,
  ): Promise<void> {
    const [current] = await tx
      .select()
      .from(paintings)
      .where(eq(paintings.id, id));
    if (!current) return;
    const fill = <T>(have: T | null, incoming: T | undefined) =>
      incoming !== undefined && (have === null || authoritative)
        ? incoming
        : undefined;

    const set: Partial<typeof paintings.$inferInsert> = {};
    if (item.years && current.yearFrom === null) {
      set.yearFrom = item.years.from;
      set.yearTo = item.years.to;
      set.yearCirca = item.years.circa ?? false;
    }
    set.widthCm = fill(current.widthCm, positive(item.widthCm));
    set.heightCm = fill(current.heightCm, positive(item.heightCm));
    set.inventoryNumber = fill(current.inventoryNumber, item.inventoryNumber);
    if (item.museum && (current.museumId === null || authoritative))
      set.museumId = await this.terms.ensureMuseum(tx, item.museum);
    if (item.wikidataId && current.wikidataId === null) {
      // Another painting may already own it (two records disagreed): keep them apart.
      const [owner] = await tx
        .select({ id: paintings.id })
        .from(paintings)
        .where(eq(paintings.wikidataId, item.wikidataId));
      if (!owner) set.wikidataId = item.wikidataId;
    }
    const changes = Object.fromEntries(
      Object.entries(set).filter(([, v]) => v !== undefined),
    );
    if (Object.keys(changes).length > 0)
      await tx.update(paintings).set(changes).where(eq(paintings.id, id));
  }

  private async writeTexts(
    tx: DbExecutor,
    id: string,
    item: ScrapedPainting,
    locales: Set<string>,
    authoritative: boolean,
  ): Promise<void> {
    const t = paintingTranslations;
    for (const [locale, name] of Object.entries(item.titles)) {
      if (!name || !locales.has(locale)) continue;
      const description = item.descriptions?.[locale] ?? null;
      const medium = item.media?.[locale] ?? null;
      await tx
        .insert(t)
        .values({ ownerId: id, locale, name, description, medium })
        .onConflictDoUpdate({
          target: [t.ownerId, t.locale],
          set: {
            description: sql`coalesce(${t.description}, excluded.description)`,
            medium: authoritative
              ? sql`coalesce(excluded.medium, ${t.medium})`
              : sql`coalesce(${t.medium}, excluded.medium)`,
          },
        });
    }
    // A description or medium in a locale without a title: only for an existing translation.
    const others = new Set([
      ...Object.keys(item.descriptions ?? {}),
      ...Object.keys(item.media ?? {}),
    ]);
    for (const locale of others) {
      if (item.titles[locale] || !locales.has(locale)) continue;
      const medium = item.media?.[locale];
      const description = item.descriptions?.[locale];
      await tx
        .update(t)
        .set({
          ...(description
            ? { description: sql`coalesce(${t.description}, ${description})` }
            : {}),
          ...(medium
            ? {
                medium: authoritative
                  ? medium
                  : sql`coalesce(${t.medium}, ${medium})`,
              }
            : {}),
        })
        .where(and(eq(t.ownerId, id), eq(t.locale, locale)));
    }
  }

  private async writeCredits(
    tx: DbExecutor,
    id: string,
    painter: PainterRef,
    item: ScrapedPainting,
  ): Promise<void> {
    const qids = (item.artists ?? [])
      .map((a) => a.wikidataId)
      .filter((q): q is string => !!q && q !== painter.wikidataId);
    const others = qids.length
      ? await tx
          .select({ id: artists.id, wikidataId: artists.wikidataId })
          .from(artists)
          .where(inArray(artists.wikidataId, qids))
      : [];
    const ordered = [
      painter.artistId,
      ...qids
        .map((q) => others.find((o) => o.wikidataId === q)?.id)
        .filter((a): a is string => !!a),
    ];
    await tx
      .insert(paintingArtists)
      .values(
        ordered.map((artistId, position) => ({
          workId: id,
          artistId,
          position,
        })),
      )
      .onConflictDoNothing();
  }

  private async writeTerms(
    tx: DbExecutor,
    id: string,
    item: ScrapedPainting,
  ): Promise<void> {
    for (const style of item.styles ?? []) {
      const targetId = await this.terms.ensure(tx, 'styles', style);
      await tx
        .insert(paintingStyles)
        .values({ ownerId: id, targetId })
        .onConflictDoNothing();
    }
    for (const keyword of item.keywords ?? []) {
      const targetId = await this.terms.ensure(tx, 'keywords', keyword);
      const weight = Math.min(
        KEYWORD_WEIGHT.max,
        Math.max(KEYWORD_WEIGHT.min, Math.round(keyword.weight)),
      );
      await tx
        .insert(paintingKeywords)
        .values({ ownerId: id, targetId, weight })
        .onConflictDoUpdate({
          target: [paintingKeywords.ownerId, paintingKeywords.targetId],
          set: {
            weight: sql`greatest(${paintingKeywords.weight}, excluded.weight)`,
          },
        });
    }
  }

  private async writeSources(
    tx: DbExecutor,
    id: string,
    item: ScrapedPainting,
  ): Promise<void> {
    const row = (r: SourceRecord) => ({
      ownerId: id,
      source: r.source,
      externalId: r.externalId,
      url: r.url ?? null,
    });
    await tx
      .insert(paintingSources)
      .values(row(item.record))
      .onConflictDoUpdate({
        target: [paintingSources.source, paintingSources.externalId],
        set: {
          url: sql`coalesce(excluded.url, ${paintingSources.url})`,
          fetchedAt: sql`now()`,
        },
      });
    const others = (item.sameAs ?? []).filter(
      (r) =>
        r.source !== item.record.source ||
        r.externalId !== item.record.externalId,
    );
    if (others.length)
      await tx
        .insert(paintingSources)
        .values(others.map(row))
        .onConflictDoNothing();
  }

  /** Queues the image and links it, unless it is not free to reuse or shows another painting. */
  private async attachImage(
    paintingId: string,
    item: ScrapedPainting,
  ): Promise<boolean> {
    const image = item.image!;
    if (!(IMAGE_LICENSES as readonly string[]).includes(image.license))
      return false;
    let imageId: string;
    try {
      const result = await this.images.enqueueImport(image.url, {
        rights: {
          license: image.license,
          credit: image.credit,
          sourcePageUrl: image.pageUrl,
        },
      });
      imageId = result.image.id;
    } catch (error) {
      this.logger.warn(
        `Image of painting ${paintingId} not queued: ${(error as Error).message}`,
      );
      return false;
    }
    try {
      const updated = await this.db
        .update(paintings)
        .set({ imageId })
        .where(and(eq(paintings.id, paintingId), isNull(paintings.imageId)))
        .returning({ id: paintings.id });
      return updated.length > 0;
    } catch (error) {
      // The same image already shows another painting (paintings_image_id_key).
      if (isUniqueViolation(error, 'paintings_image_id_key')) return false;
      throw error;
    }
  }
}

function positive(n: number | undefined): number | undefined {
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined;
}
