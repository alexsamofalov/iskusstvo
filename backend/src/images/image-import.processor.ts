import { Processor, WorkerHost } from '@nestjs/bullmq';
import { createHash } from 'node:crypto';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InjectDisk,
  StorageFileNotFoundError,
  type StorageDisk,
} from '@nestjs/storage';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import type { Env } from '../config/env.js';
import type { ImageUpload } from '../db/schema.js';
import { PUBLIC_DISK, RAW_DISK } from '../storage/storage.config.js';
import { HostRateLimiter } from './host-rate-limiter.js';
import { ImageDownloader } from './image-downloader.js';
import { imageMetrics } from './image-metrics.js';
import {
  extensionForFormat,
  InvalidImageError,
  processImage,
} from './image-pipeline.js';
import {
  IMAGE_IMPORT_QUEUE,
  PUBLIC_CACHE_CONTROL,
  rawKey,
  uploadKey,
  variantKey,
  type ImageImportJobData,
} from './images.constants.js';
import {
  CONTENT_HASH_INDEX,
  ImagesRepository,
  isUniqueViolation,
  type ImageAssets,
  type ReadyImageData,
} from './images.repository.js';
import { DownloadError } from './safe-download.js';

export type ImportJobResult =
  | { status: 'ready'; width: number; height: number }
  | { status: 'duplicate'; of: string }
  | {
      status: 'skipped';
      reason: 'missing' | 'already-ready' | 'alias' | 'awaiting-upload';
    };

/** The uploaded file is not in storage (any more): another attempt can't help. */
export class UploadMissingError extends Error {
  constructor(id: string) {
    super(`The uploaded file for image ${id} is missing`);
    this.name = 'UploadMissingError';
  }
}

/** How many times a job may be parked for a source's Retry-After (on top of its attempts). */
export const MAX_RETRY_AFTER_DELAYS = 5;

/** The original's bytes, wherever they came from. */
interface SourceBytes {
  body: Buffer;
  contentType: string;
  sha256: string;
  /** Already on the raw disk under this key: copied (or kept) instead of uploaded again. */
  storedAt?: string;
}

const PUBLIC_KEY_COLUMNS = [
  'image',
  'imageSocial',
  'desktopThumb',
  'mobileThumb',
] as const;

/**
 * Gets the original (downloaded from its URL, or the file a client uploaded), stores it
 * untouched (private), generates the web variants and stores them (public) under
 * content-versioned keys, then marks the row ready.
 *
 * - The same bytes behind another URL are not processed again: the row becomes an alias.
 * - A retry rewrites the same keys (same bytes → same version), so it is always safe.
 * - A forced reprocess works from the stored original (no new download), keeps the current
 *   files live until the new ones are stored, then deletes the old ones.
 */
@Processor(IMAGE_IMPORT_QUEUE)
export class ImageImportProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(ImageImportProcessor.name);

  constructor(
    private readonly repo: ImagesRepository,
    private readonly downloader: ImageDownloader,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
    @InjectDisk(RAW_DISK) private readonly rawDisk: StorageDisk,
    private readonly config: ConfigService<Env, true>,
    private readonly hostLimiter: HostRateLimiter,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    // AVIF encoding is CPU-heavy: keep a small number of images in flight per worker process.
    this.worker.concurrency = this.config.get('IMAGE_WORKER_CONCURRENCY', {
      infer: true,
    });
  }

  async process(
    job: Job<ImageImportJobData>,
    token?: string,
  ): Promise<ImportJobResult> {
    const started = performance.now();
    try {
      const result = await this.run(job, token);
      if (result.status !== 'skipped') {
        imageMetrics.duration.record(performance.now() - started, {
          outcome: result.status,
        });
        imageMetrics.outcomes.add(1, { outcome: result.status });
      }
      return result;
    } catch (error) {
      if (!(error instanceof DelayedError)) {
        const outcome =
          error instanceof UnrecoverableError ||
          job.attemptsMade + 1 >= (job.opts.attempts ?? 1)
            ? 'failed'
            : 'retry';
        imageMetrics.outcomes.add(1, { outcome });
      }
      throw error;
    }
  }

  private async run(
    job: Job<ImageImportJobData>,
    token?: string,
  ): Promise<ImportJobResult> {
    const { imageId, force = false } = job.data;
    const row = await this.repo.findById(imageId);
    if (!row) return { status: 'skipped', reason: 'missing' };
    if (row.duplicateOf) return { status: 'skipped', reason: 'alias' };
    if (row.status === 'awaiting_upload')
      return { status: 'skipped', reason: 'awaiting-upload' };
    const reprocessing = row.status === 'ready';
    if (reprocessing && !force)
      return { status: 'skipped', reason: 'already-ready' };

    // A reprocess contacts no source host, and leaves the row ready (the old files keep being
    // served) until it succeeds. Uploads have no host to be polite to.
    if (!reprocessing) {
      if (row.source === 'url')
        await this.waitForHostSlot(job, token, sourceUrl(row));
      await this.repo.markProcessing(imageId);
    }
    try {
      const source = reprocessing
        ? await this.readStoredOriginal(row)
        : row.source === 'upload'
          ? await this.readUpload(imageId)
          : await this.download(sourceUrl(row));
      const result = await this.importSource(row, source, reprocessing);
      // The original is now under its raw key (or shared with the alias's original).
      if (source.storedAt === uploadKey(imageId))
        await this.discardUpload(imageId);
      return result;
    } catch (error) {
      if (reprocessing) throw error; // the row keeps its previous, working files
      return await this.handleFailure(job, token, error, row);
    }
  }

  private async importSource(
    row: ImageUpload,
    source: SourceBytes,
    reprocessing: boolean,
  ): Promise<ImportJobResult> {
    const imageId = row.id;
    if (!reprocessing) {
      const original = await this.repo.findReadyByHash(source.sha256, imageId);
      if (original) return await this.becomeAlias(imageId, original);
    }

    const data = await this.storeVariants(imageId, source);
    try {
      await this.repo.markReady(imageId, data);
    } catch (error) {
      // Another image with the same bytes finished first (both passed the lookup above).
      if (!isUniqueViolation(error, CONTENT_HASH_INDEX)) throw error;
      const winner = await this.repo.findReadyByHash(source.sha256, imageId);
      if (!winner) throw error;
      await this.deleteFiles(imageId, keysOf(data), []);
      return await this.becomeAlias(imageId, winner);
    }

    if (reprocessing) {
      const aliases = await this.repo.updateAliases(imageId, data);
      await this.deleteFiles(imageId, keysOf(row), keysOf(data));
      this.logger.log(
        `Image ${imageId} reprocessed (${aliases} alias(es) updated)`,
      );
    } else {
      this.logger.log(`Image ${imageId} ready (${data.width}×${data.height})`);
    }
    return { status: 'ready', width: data.width, height: data.height };
  }

  /**
   * Takes a per-host download slot. When the host is busy, the job is parked until its slot
   * (DelayedError: not a failed attempt) and remembers that the slot is already reserved.
   */
  private async waitForHostSlot(
    job: Job<ImageImportJobData>,
    token: string | undefined,
    url: string,
  ) {
    if (job.data.hostSlotAt !== undefined) {
      // Woken up for the slot reserved earlier: go, and forget it so a later retry queues again.
      const { hostSlotAt: _, ...data } = job.data;
      await job.updateData(data);
      return;
    }
    if (!token) return; // not running inside a BullMQ worker (can't be delayed)
    const waitMs = await this.hostLimiter.reserve(new URL(url).hostname);
    if (waitMs <= 0) return;
    const at = Date.now() + waitMs;
    await job.updateData({ ...job.data, hostSlotAt: at });
    await job.moveToDelayed(at, token);
    throw new DelayedError();
  }

  private async download(url: string): Promise<SourceBytes> {
    const { body, contentType, sha256 } = await this.downloader.download(url);
    imageMetrics.downloadedBytes.add(body.length);
    return { body, contentType, sha256 };
  }

  /** The file a client uploaded through a presigned URL. */
  private async readUpload(id: string): Promise<SourceBytes> {
    const key = uploadKey(id);
    let file;
    try {
      file = await this.rawDisk.get(key);
    } catch (error) {
      if (error instanceof StorageFileNotFoundError)
        throw new UploadMissingError(id);
      throw error;
    }
    // The signed URL fixed the size already; this guards against a misconfigured store.
    const maxBytes = this.config.get('IMAGE_IMPORT_MAX_BYTES', { infer: true });
    if (file.size > maxBytes) {
      file.body.destroy();
      throw new InvalidImageError(
        `Uploaded file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`,
      );
    }
    const body = Buffer.concat(await file.body.toArray());
    return {
      body,
      contentType: file.contentType,
      sha256: createHash('sha256').update(body).digest('hex'),
      storedAt: key,
    };
  }

  /** Best effort, like other cleanups: a leftover upload costs storage, not correctness. */
  private async discardUpload(id: string): Promise<void> {
    try {
      await this.rawDisk.delete(uploadKey(id));
    } catch (error) {
      this.logger.warn(
        `Image ${id}: uploaded file could not be deleted (${(error as Error).message})`,
      );
    }
  }

  /** The untouched original kept on the raw disk: what a reprocess works from. */
  private async readStoredOriginal(row: ImageUpload): Promise<SourceBytes> {
    if (!row.rawImage)
      throw new Error(`Image ${row.id} has no stored original to reprocess`);
    const file = await this.rawDisk.get(row.rawImage);
    const body = Buffer.concat(await file.body.toArray());
    return {
      body,
      contentType: file.contentType,
      sha256: createHash('sha256').update(body).digest('hex'),
      storedAt: row.rawImage,
    };
  }

  private async becomeAlias(
    imageId: string,
    original: ImageUpload,
  ): Promise<ImportJobResult> {
    await this.repo.markAlias(imageId, original);
    this.logger.log(
      `Image ${imageId} has the same bytes as ${original.id}: stored as an alias`,
    );
    return { status: 'duplicate', of: original.id };
  }

  private async storeVariants(
    imageId: string,
    source: SourceBytes,
  ): Promise<ReadyImageData> {
    const processed = await processImage(source.body);
    const raw = rawKey(imageId, extensionForFormat(processed.sourceFormat));
    const variants = {
      image: [
        variantKey(imageId, 'image', processed.image.body),
        processed.image,
      ],
      desktopThumb: [
        variantKey(imageId, 'desktop', processed.desktopThumb.body),
        processed.desktopThumb,
      ],
      mobileThumb: [
        variantKey(imageId, 'mobile', processed.mobileThumb.body),
        processed.mobileThumb,
      ],
      imageSocial: [
        variantKey(imageId, 'social', processed.social.body),
        processed.social,
      ],
    } as const;

    await Promise.all([
      this.storeOriginal(raw, source),
      ...Object.values(variants).map(([key, variant]) =>
        this.publicDisk.put(key, variant.body, {
          contentType: variant.contentType,
          cacheControl: PUBLIC_CACHE_CONTROL,
        }),
      ),
    ]);

    return {
      width: processed.width,
      height: processed.height,
      ratio: processed.ratio,
      dominantColor: processed.dominantColor,
      placeholder: processed.placeholder,
      contentSha256: source.sha256,
      rawImage: raw,
      image: variants.image[0],
      desktopThumb: variants.desktopThumb[0],
      mobileThumb: variants.mobileThumb[0],
      imageSocial: variants.imageSocial[0],
    };
  }

  /** Puts the original on the raw disk, unless it is already there (a server-side copy then). */
  private async storeOriginal(key: string, source: SourceBytes): Promise<void> {
    if (source.storedAt === key) return;
    if (source.storedAt) {
      await this.rawDisk.copy(source.storedAt, key);
      return;
    }
    await this.rawDisk.put(key, source.body, {
      contentType: source.contentType,
    });
  }

  /** Best effort: a leftover file costs storage, not correctness, so failures are only logged. */
  private async deleteFiles(
    imageId: string,
    keys: FileKeys,
    keep: FileKeys | [],
  ): Promise<void> {
    const keepSet = new Set(
      Array.isArray(keep) ? [] : [keep.raw, ...keep.public],
    );
    const deletions = [
      ...keys.public
        .filter((k) => !keepSet.has(k))
        .map((k) => this.publicDisk.delete(k)),
      ...(keys.raw && !keepSet.has(keys.raw)
        ? [this.rawDisk.delete(keys.raw)]
        : []),
    ];
    const results = await Promise.allSettled(deletions);
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed > 0)
      this.logger.warn(
        `Image ${imageId}: ${failed} old file(s) could not be deleted`,
      );
  }

  private async handleFailure(
    job: Job<ImageImportJobData>,
    token: string | undefined,
    error: unknown,
    row: ImageUpload,
  ): Promise<never> {
    const { imageId } = job.data;
    const permanent = isPermanent(error);
    const message = error instanceof Error ? error.message : String(error);
    // attemptsMade = failed attempts before this one. (attemptsStarted would also count
    // Retry-After / host-slot delays and stalls, which BullMQ does not charge as attempts.)
    const attempts = job.opts.attempts ?? 1;
    const lastAttempt = job.attemptsMade + 1 >= attempts;
    if (permanent || lastAttempt) {
      await this.repo.markFailed(imageId, message);
      this.logger.warn(`Image ${imageId} failed: ${message}`);
      // An upload that can't be processed is dropped; after transient errors it is kept, so
      // completeImageUpload can retry it.
      if (permanent && row.source === 'upload')
        await this.discardUpload(imageId);
      // UnrecoverableError tells BullMQ not to spend the remaining attempts.
      throw permanent ? new UnrecoverableError(message) : error;
    }

    // The source asked us to come back later (429/503 + Retry-After): wait exactly that long
    // instead of the generic backoff. DelayedError parks the job without using up an attempt.
    const retryAfterMs =
      error instanceof DownloadError ? error.retryAfterMs : undefined;
    // Capped, so a source that always answers 429 can't keep the job alive forever.
    const delays = job.data.retryAfterDelays ?? 0;
    if (
      retryAfterMs !== undefined &&
      token &&
      delays < MAX_RETRY_AFTER_DELAYS
    ) {
      await job.updateData({ ...job.data, retryAfterDelays: delays + 1 });
      await job.moveToDelayed(Date.now() + retryAfterMs, token);
      this.logger.log(
        `Image ${imageId}: source asked to retry in ${Math.round(retryAfterMs / 1000)}s`,
      );
      throw new DelayedError();
    }
    throw error;
  }
}

interface FileKeys {
  raw: string | null;
  public: string[];
}

function keysOf(
  assets:
    | Pick<ImageAssets, 'rawImage' | (typeof PUBLIC_KEY_COLUMNS)[number]>
    | ImageUpload,
): FileKeys {
  return {
    raw: assets.rawImage,
    public: PUBLIC_KEY_COLUMNS.map((c) => assets[c]).filter(
      (k): k is string => !!k,
    ),
  };
}

/** Errors another attempt cannot fix. */
export function isPermanent(error: unknown): boolean {
  if (error instanceof DownloadError) return !error.retryable;
  return (
    error instanceof InvalidImageError || error instanceof UploadMissingError
  );
}

/** A URL import's source URL (the database guarantees one for that source). */
function sourceUrl(row: ImageUpload): string {
  if (!row.originalUrl) throw new Error(`Image ${row.id} has no source URL`);
  return row.originalUrl;
}
