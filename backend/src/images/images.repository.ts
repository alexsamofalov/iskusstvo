import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import {
  DRIZZLE,
  type Database,
  type DbExecutor,
  type Transaction,
} from '../db/db.module.js';
import { imageUploads, type ImageUpload } from '../db/schema.js';

/** Everything an alias copies from the image it duplicates. */
export interface ImageAssets {
  width: number;
  height: number;
  ratio: number;
  dominantColor: string;
  placeholder: string;
  rawImage: string;
  image: string;
  imageSocial: string;
  desktopThumb: string;
  mobileThumb: string;
}

export interface ReadyImageData extends ImageAssets {
  contentSha256: string;
}

/** Position in the newest-first listing; the next page starts strictly after it. */
export interface ListCursor {
  dateAdd: Date;
  id: string;
}

const ASSET_COLUMNS = [
  'width',
  'height',
  'ratio',
  'dominantColor',
  'placeholder',
  'rawImage',
  'image',
  'imageSocial',
  'desktopThumb',
  'mobileThumb',
] as const satisfies readonly (keyof ImageAssets)[];

/** Copies the asset columns of a ready row (they are non-null once ready). */
export function assetsOf(row: ImageUpload): ImageAssets {
  return Object.fromEntries(
    ASSET_COLUMNS.map((k) => [k, row[k]]),
  ) as unknown as ImageAssets;
}

/** Postgres unique violation on the given index/constraint (Drizzle wraps the driver error). */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const pg = (
    error as { cause?: { code?: string; constraint?: string } } | undefined
  )?.cause;
  return pg?.code === '23505' && pg.constraint === constraint;
}

export const CONTENT_HASH_INDEX = 'image_uploads_content_sha256_key';

const MAX_ERROR_LENGTH = 1000;

@Injectable()
export class ImagesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Runs `work` in one database transaction (commit on success, rollback on throw). */
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  /** Inserts a new pending row; returns undefined when the URL already exists (unique index). */
  async insertIfAbsent(
    originalUrl: string,
    db: DbExecutor = this.db,
  ): Promise<ImageUpload | undefined> {
    const [row] = await db
      .insert(imageUploads)
      .values({ originalUrl })
      .onConflictDoNothing({ target: imageUploads.originalUrl })
      .returning();
    return row;
  }

  /** A row for a client upload, waiting for the file (no URL: the bytes come from the client). */
  async insertUpload(): Promise<ImageUpload> {
    const [row] = await this.db
      .insert(imageUploads)
      .values({ source: 'upload', status: 'awaiting_upload' })
      .returning();
    return row;
  }

  /**
   * An upload's file has arrived (or a failed upload is retried): → pending. Conditional, so
   * two concurrent completions can't both queue it.
   * @returns the row only if it changed
   */
  async markUploaded(
    id: string,
    db: DbExecutor = this.db,
  ): Promise<ImageUpload | undefined> {
    const [row] = await db
      .update(imageUploads)
      .set({ status: 'pending', error: null })
      .where(
        and(
          eq(imageUploads.id, id),
          eq(imageUploads.source, 'upload'),
          inArray(imageUploads.status, ['awaiting_upload', 'failed']),
        ),
      )
      .returning();
    return row;
  }

  async findById(id: string): Promise<ImageUpload | undefined> {
    return this.db.query.imageUploads.findFirst({
      where: eq(imageUploads.id, id),
    });
  }

  async findByUrl(originalUrl: string): Promise<ImageUpload | undefined> {
    return this.db.query.imageUploads.findFirst({
      where: eq(imageUploads.originalUrl, originalUrl),
    });
  }

  /**
   * Newest first, keyset pagination: `WHERE (date_add, id) < cursor` walks the
   * (date_add, id) index, so page 1000 costs the same as page 1 (OFFSET would scan
   * and throw away every earlier row). The id breaks ties between equal timestamps.
   * Fetches one extra row to tell whether there is a next page.
   */
  async listPage(
    first: number,
    after?: ListCursor,
  ): Promise<{ items: ImageUpload[]; hasNextPage: boolean }> {
    const rows = await this.db
      .select()
      .from(imageUploads)
      .where(
        after
          ? sql`(${imageUploads.dateAdd}, ${imageUploads.id}) < (${after.dateAdd}, ${after.id})`
          : undefined,
      )
      .orderBy(desc(imageUploads.dateAdd), desc(imageUploads.id))
      .limit(first + 1);
    return { items: rows.slice(0, first), hasNextPage: rows.length > first };
  }

  /** Total rows. A full count is not free on a big table, so the API only runs it when asked. */
  async count(): Promise<number> {
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(imageUploads);
    return total;
  }

  /** The ready, non-alias image with these exact original bytes, other than `excludeId`. */
  async findReadyByHash(
    contentSha256: string,
    excludeId: string,
  ): Promise<ImageUpload | undefined> {
    return this.db.query.imageUploads.findFirst({
      where: and(
        eq(imageUploads.contentSha256, contentSha256),
        isNull(imageUploads.duplicateOf),
        eq(imageUploads.status, 'ready'),
        ne(imageUploads.id, excludeId),
      ),
    });
  }

  /** Makes `id` a ready alias of `original`: same files, nothing new stored. */
  async markAlias(id: string, original: ImageUpload): Promise<void> {
    await this.db
      .update(imageUploads)
      .set({
        ...assetsOf(original),
        contentSha256: original.contentSha256,
        duplicateOf: original.id,
        status: 'ready',
        error: null,
      })
      .where(eq(imageUploads.id, id));
  }

  /** After a reprocess, points every alias at the original's new files. */
  async updateAliases(
    originalId: string,
    assets: ImageAssets,
  ): Promise<number> {
    const rows = await this.db
      .update(imageUploads)
      .set(assets)
      .where(eq(imageUploads.duplicateOf, originalId))
      .returning({ id: imageUploads.id });
    return rows.length;
  }

  /** failed → pending; returns the row only if it was failed. */
  async resetFailed(
    id: string,
    db: DbExecutor = this.db,
  ): Promise<ImageUpload | undefined> {
    const [row] = await db
      .update(imageUploads)
      .set({ status: 'pending', error: null })
      .where(and(eq(imageUploads.id, id), eq(imageUploads.status, 'failed')))
      .returning();
    return row;
  }

  async markProcessing(id: string): Promise<void> {
    await this.db
      .update(imageUploads)
      .set({ status: 'processing', error: null })
      .where(eq(imageUploads.id, id));
  }

  async markReady(id: string, data: ReadyImageData): Promise<void> {
    await this.db
      .update(imageUploads)
      .set({ ...data, status: 'ready', error: null })
      .where(eq(imageUploads.id, id));
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.db
      .update(imageUploads)
      .set({ status: 'failed', error: error.slice(0, MAX_ERROR_LENGTH) })
      .where(eq(imageUploads.id, id));
  }

  /** Uploads created before `before` whose file was never confirmed. */
  async findAbandonedUploads(before: Date): Promise<string[]> {
    const rows = await this.db
      .select({ id: imageUploads.id })
      .from(imageUploads)
      .where(
        and(
          eq(imageUploads.status, 'awaiting_upload'),
          lt(imageUploads.dateAdd, before),
        ),
      )
      .limit(500);
    return rows.map((r) => r.id);
  }

  /**
   * Deletes an upload row only while it still awaits its file, so a completion that arrives
   * at the same moment wins. @returns true if the row was deleted
   */
  async deleteAwaitingUpload(id: string): Promise<boolean> {
    const rows = await this.db
      .delete(imageUploads)
      .where(
        and(
          eq(imageUploads.id, id),
          eq(imageUploads.status, 'awaiting_upload'),
        ),
      )
      .returning({ id: imageUploads.id });
    return rows.length > 0;
  }

  /** Rows stuck in pending/processing longer than the given ages. */
  async findStale(
    now: Date,
    pendingMs: number,
    processingMs: number,
  ): Promise<ImageUpload[]> {
    const pendingBefore = new Date(now.getTime() - pendingMs);
    const processingBefore = new Date(now.getTime() - processingMs);
    return this.db
      .select()
      .from(imageUploads)
      .where(
        or(
          and(
            eq(imageUploads.status, 'pending'),
            lt(imageUploads.updatedAt, pendingBefore),
          ),
          and(
            eq(imageUploads.status, 'processing'),
            lt(imageUploads.updatedAt, processingBefore),
          ),
        ),
      )
      .limit(500);
  }
}
