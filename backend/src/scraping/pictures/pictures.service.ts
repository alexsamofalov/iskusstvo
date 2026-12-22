import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, isNotNull, isNull, notExists, sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import { artistImages, artists, novels, poems } from '../../db/schema/index.js';
import { ImagesService } from '../../images/images.service.js';
import type { ImageRef } from '../scraped.js';
import { SourceHttp } from '../source-http.js';
import {
  freeImage,
  WikidataClient,
  type CommonsFile,
} from '../wikidata/wikidata.client.js';

const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
/** Items per SPARQL query and titles per Wikipedia request. */
const BATCH = 50;

/** What can get a picture this way. A book takes the picture of its work. */
export const PICTURE_KINDS = ['novel', 'poem', 'book', 'artist'] as const;
export type PictureKind = (typeof PICTURE_KINDS)[number];

/** Where an item's picture may come from, best first. */
export interface PictureLeads {
  /** Commons files: the item's own image (P18), then its editions' (P629). */
  files: string[];
  /** Its English Wikipedia article, whose main image is the last resort. */
  article?: string;
}

export interface PicturesOptions {
  kinds?: readonly PictureKind[];
  /** Only the first N items of each kind (for a trial run). */
  limit?: number;
  onProgress?: (kind: PictureKind, done: number, total: number) => void;
}

/** Per kind: how many items had no picture, and how many got one. */
export type PicturesReport = Partial<
  Record<PictureKind, { missing: number; found: number }>
>;

/**
 * The first free (public domain or CC0) picture among an item's leads: its own files, then its
 * Wikipedia article's main image.
 */
export function choosePicture(
  leads: PictureLeads,
  articleImage: string | undefined,
  files: ReadonlyMap<string, CommonsFile>,
): ImageRef | undefined {
  for (const name of [
    ...leads.files,
    ...(articleImage ? [articleImage] : []),
  ]) {
    const image = freeImage(files.get(name));
    if (image) return image;
  }
  return undefined;
}

/**
 * Gives novels, poems, books and artists that have no picture one from Wikimedia: the work's or
 * person's own Wikidata image (P18), else one of a work's editions', else the main image of its
 * English Wikipedia article. Only Commons files that are public domain or CC0 count (Wikipedia's
 * non-free covers aren't on Commons). A book takes its work's picture. Images are imported like
 * any other (deduplicated, processed by the worker).
 */
@Injectable()
export class PicturesService {
  private readonly logger = new Logger(PicturesService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly wikidata: WikidataClient,
    private readonly http: SourceHttp,
    private readonly images: ImagesService,
  ) {}

  async fill(options: PicturesOptions = {}): Promise<PicturesReport> {
    const kinds = options.kinds?.length ? options.kinds : PICTURE_KINDS;
    const report: PicturesReport = {};
    // Works first: a book takes the picture its work just got.
    for (const kind of ['novel', 'poem', 'artist', 'book'] as const) {
      if (!kinds.includes(kind)) continue;
      report[kind] =
        kind === 'book'
          ? await this.fillBooks()
          : await this.fillItems(kind, options);
    }
    return report;
  }

  private async fillItems(
    kind: Exclude<PictureKind, 'book'>,
    { limit, onProgress }: PicturesOptions,
  ): Promise<{ missing: number; found: number }> {
    const items = await this.missing(kind, limit);
    let found = 0;
    for (let i = 0; i < items.length; i += BATCH) {
      const batch = items.slice(i, i + BATCH);
      const leads = await this.leads(
        batch.map((b) => b.qid),
        kind !== 'artist',
      );
      const articles = await this.articleImages(
        [...leads.values()].flatMap((l) => (l.article ? [l.article] : [])),
      );
      const files = await this.wikidata.commonsFiles([
        ...[...leads.values()].flatMap((l) => l.files),
        ...articles.values(),
      ]);
      for (const { id, qid } of batch) {
        const lead = leads.get(qid);
        if (!lead) continue;
        const image = choosePicture(
          lead,
          lead.article ? articles.get(lead.article) : undefined,
          files,
        );
        if (image && (await this.attach(kind, id, image))) found++;
      }
      onProgress?.(kind, Math.min(i + BATCH, items.length), items.length);
    }
    return { missing: items.length, found };
  }

  /** Items of a kind with a Wikidata id and no picture. */
  private async missing(
    kind: Exclude<PictureKind, 'book'>,
    limit: number | undefined,
  ): Promise<{ id: string; qid: string }[]> {
    const query =
      kind === 'artist'
        ? this.db
            .select({ id: artists.id, qid: artists.wikidataId })
            .from(artists)
            .where(
              and(
                isNotNull(artists.wikidataId),
                notExists(
                  this.db
                    .select({ one: sql`1` })
                    .from(artistImages)
                    .where(eq(artistImages.artistId, artists.id)),
                ),
              ),
            )
        : (() => {
            const work = kind === 'novel' ? novels : poems;
            return this.db
              .select({ id: work.id, qid: work.wikidataId })
              .from(work)
              .where(and(isNotNull(work.wikidataId), isNull(work.imageId)));
          })();
    const rows = limit ? await query.limit(limit) : await query;
    return rows as { id: string; qid: string }[];
  }

  /** Per item: its own image, its editions' images (works only) and its English article. */
  async leads(
    qids: readonly string[],
    editions: boolean,
  ): Promise<Map<string, PictureLeads>> {
    const rows = await this.wikidata.sparql(`
      SELECT ?w (GROUP_CONCAT(DISTINCT ?img; separator="|") AS ?own)
        (GROUP_CONCAT(DISTINCT ?eimg; separator="|") AS ?eds) (SAMPLE(?title) AS ?article)
      WHERE {
        VALUES ?w { ${qids.map((q) => `wd:${q}`).join(' ')} }
        OPTIONAL { ?w wdt:P18 ?img }
        ${editions ? 'OPTIONAL { ?e wdt:P629 ?w ; wdt:P18 ?eimg }' : ''}
        OPTIONAL { ?page schema:about ?w ; schema:isPartOf <https://en.wikipedia.org/> ;
                         schema:name ?title }
      } GROUP BY ?w`);
    const file = (iri: string) =>
      decodeURIComponent(iri.split('/Special:FilePath/')[1] ?? '').replace(
        /_/g,
        ' ',
      );
    return new Map(
      rows.map((r) => [
        r.w!,
        {
          files: [
            ...new Set(
              [...(r.own ?? '').split('|'), ...(r.eds ?? '').split('|')]
                .filter(Boolean)
                .map(file)
                .filter(Boolean),
            ),
          ],
          ...(r.article ? { article: r.article } : {}),
        },
      ]),
    );
  }

  /** The main image of each English Wikipedia article (free files only), by article title. */
  async articleImages(titles: readonly string[]): Promise<Map<string, string>> {
    const unique = [...new Set(titles)];
    const images = new Map<string, string>();
    for (let i = 0; i < unique.length; i += BATCH) {
      const batch = unique.slice(i, i + BATCH);
      const params = new URLSearchParams({
        action: 'query',
        prop: 'pageimages',
        piprop: 'name',
        redirects: '1',
        titles: batch.join('|'),
        format: 'json',
        formatversion: '2',
      });
      const res = await this.http.json<{
        query?: {
          normalized?: { from: string; to: string }[];
          redirects?: { from: string; to: string }[];
          pages?: { title: string; pageimage?: string }[];
        };
      }>(`${WIKIPEDIA_API}?${params}`);
      const q = res.query ?? {};
      const image = new Map(
        (q.pages ?? []).flatMap((p) =>
          p.pageimage ? [[p.title, p.pageimage.replace(/_/g, ' ')]] : [],
        ),
      );
      for (const title of batch) {
        let t = title;
        for (const step of [q.normalized ?? [], q.redirects ?? []])
          t = step.find((s) => s.from === t)?.to ?? t;
        const name = image.get(t);
        if (name) images.set(title, name);
      }
    }
    return images;
  }

  /** Imports the image and links it, unless the item got a picture meanwhile. */
  private async attach(
    kind: Exclude<PictureKind, 'book'>,
    id: string,
    picture: ImageRef,
  ): Promise<boolean> {
    try {
      const { image } = await this.images.enqueueImport(picture.url, {
        rights: {
          license: picture.license,
          credit: picture.credit,
          sourcePageUrl: picture.pageUrl,
        },
      });
      if (kind === 'artist') {
        const linked = await this.db
          .insert(artistImages)
          .values({ artistId: id, imageId: image.id, position: 0 })
          .onConflictDoNothing()
          .returning({ id: artistImages.imageId });
        return linked.length > 0;
      }
      const work = kind === 'novel' ? novels : poems;
      const set = await this.db
        .update(work)
        .set({ imageId: image.id })
        .where(and(eq(work.id, id), isNull(work.imageId)))
        .returning({ id: work.id });
      return set.length > 0;
    } catch (error) {
      this.logger.warn(
        `Picture ${picture.url} of ${kind} ${id} not queued: ${(error as Error).message}`,
      );
      return false;
    }
  }

  /** Books with no cover take the picture of a work they hold. */
  private async fillBooks(): Promise<{ missing: number; found: number }> {
    const [{ missing }] = (
      await this.db.execute(
        sql`SELECT count(*)::int AS missing FROM books WHERE image_id IS NULL`,
      )
    ).rows as [{ missing: number }];
    const result = await this.db.execute(sql`
      UPDATE books b SET image_id = w.image_id, updated_at = now()
      FROM (
        SELECT bn.book_id, n.image_id FROM book_novels bn JOIN novels n ON n.id = bn.novel_id
        WHERE n.image_id IS NOT NULL
        UNION ALL
        SELECT bp.book_id, p.image_id FROM book_poems bp JOIN poems p ON p.id = bp.poem_id
        WHERE p.image_id IS NOT NULL
      ) w
      WHERE b.id = w.book_id AND b.image_id IS NULL`);
    return { missing, found: result.rowCount ?? 0 };
  }
}
