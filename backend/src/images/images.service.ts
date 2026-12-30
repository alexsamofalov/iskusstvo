import { InjectQueue } from '@nestjs/bullmq';
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Outbox } from '@nestjs/outbox';
import { context, propagation } from '@opentelemetry/api';
import type { Queue } from 'bullmq';
import type { Transaction } from '../db/db.module.js';
import type { ImageUpload } from '../db/schema/index.js';
import {
  CLOCK,
  IMAGE_IMPORT_JOB,
  IMAGE_IMPORT_QUEUE,
  IMAGE_IMPORT_REQUESTED,
  importDedupId,
  STALE_PENDING_MS,
  STALE_PROCESSING_MS,
  type Clock,
  type ImageImportJobData,
} from './images.constants.js';
import {
  ImagesRepository,
  type ImageRights,
  type ListCursor,
} from './images.repository.js';
import { StorageSource } from '../uploads/storage-source.js';
import { normalizeSourceUrl } from '../uploads/url-normalize.js';

export interface EnqueueResult {
  image: ImageUpload;
  /** A new row was inserted (the URL was not known before). */
  created: boolean;
  /** This call requested an import (the job reaches the queue through the outbox). */
  queued: boolean;
}

/**
 * The single entry point for importing images. Every caller — GraphQL, CLI, cron, other
 * modules — goes through `enqueueImport`; the heavy work happens later in the worker.
 */
@Injectable()
export class ImagesService {
  private readonly logger = new Logger(ImagesService.name);

  constructor(
    private readonly repo: ImagesRepository,
    @InjectQueue(IMAGE_IMPORT_QUEUE)
    private readonly queue: Queue<ImageImportJobData>,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly outbox: Outbox<Transaction>,
    private readonly storageSource: StorageSource,
  ) {}

  /**
   * Registers a source URL and queues its import. Idempotent: the same (normalized) URL never
   * creates a second row or download. A `failed` image is retried only with `retryFailed`.
   * A URL of a file already in our bucket's raw/ area is stored in one canonical form, so the
   * same file is one image whichever endpoint or query string the caller used.
   * `rights` records the image's license, credit and source page unless it already has some.
   * @throws InvalidSourceUrlError for malformed / non-http(s) URLs
   */
  async enqueueImport(
    url: string,
    options: { retryFailed?: boolean; rights?: ImageRights } = {},
  ): Promise<EnqueueResult> {
    const result = await this.enqueue(url, options);
    if (options.rights && !result.image.license) {
      await this.repo.setRightsIfMissing(result.image.id, options.rights);
      result.image = {
        ...result.image,
        license: options.rights.license,
        credit: options.rights.credit ?? null,
        sourcePageUrl: options.rights.sourcePageUrl ?? null,
      };
    }
    return result;
  }

  private async enqueue(
    url: string,
    options: { retryFailed?: boolean },
  ): Promise<EnqueueResult> {
    const normalized = normalizeSourceUrl(url);
    const storedKey = this.storageSource.rawKeyOf(normalized);
    const originalUrl =
      storedKey === undefined
        ? normalized
        : this.storageSource.canonicalUrl(storedKey);

    // The row and the "queue its import" message commit together: if Redis is down right now,
    // the outbox relay delivers the job once it is back. Nothing is lost between two systems.
    const inserted = await this.repo.transaction(async (tx) => {
      const row = await this.repo.insertIfAbsent(originalUrl, tx);
      if (row) await this.requestImport(tx, row.id);
      return row;
    });
    if (inserted) {
      this.outbox.notify(); // publish now instead of at the next poll
      return { image: inserted, created: true, queued: true };
    }

    const existing = await this.repo.findByUrl(originalUrl);
    if (!existing) {
      // Only possible if the row was deleted between the two statements.
      throw new Error(`Image for ${originalUrl} disappeared during enqueue`);
    }

    if (existing.status === 'failed' && options.retryFailed) {
      const reset = await this.repo.transaction(async (tx) => {
        const row = await this.repo.resetFailed(existing.id, tx);
        if (row) await this.requestImport(tx, row.id);
        return row;
      });
      if (reset) {
        this.outbox.notify();
        return { image: reset, created: false, queued: true };
      }
    }
    return { image: existing, created: false, queued: false };
  }

  findById(id: string): Promise<ImageUpload | undefined> {
    return this.repo.findById(id);
  }

  listPage(first: number, after?: ListCursor) {
    return this.repo.listPage(first, after);
  }

  count(): Promise<number> {
    return this.repo.count();
  }

  /**
   * Re-runs the pipeline for a ready image (e.g. after changing quality settings).
   * The current files stay live until the new ones are stored; new files get new
   * versioned keys, and the old ones are deleted afterwards. An alias reprocesses its original.
   * @returns the image that was queued, or undefined when it does not exist or is not ready
   */
  async reprocess(
    id: string,
  ): Promise<{ image: ImageUpload; queued: boolean } | undefined> {
    let row = await this.repo.findById(id);
    if (row?.duplicateOf) row = await this.repo.findById(row.duplicateOf);
    if (row?.status !== 'ready') return undefined;
    return {
      image: row,
      queued: await this.queueImport(row.id, { force: true }),
    };
  }

  /**
   * Reprocesses every ready image whose original is wider than `width` (0: all of them), e.g.
   * after a variant got bigger: narrower ones would come out the same, as nothing is upscaled.
   * @returns how many images matched, and how many jobs were queued (the rest already were)
   */
  async reprocessWiderThan(
    width: number,
  ): Promise<{ found: number; queued: number }> {
    const ids = await this.repo.readyIdsWiderThan(width);
    let queued = 0;
    for (const id of ids) {
      if (await this.queueImport(id, { force: true })) queued++;
    }
    return { found: ids.length, queued };
  }

  /**
   * Re-queues rows whose job was lost: the enqueue after INSERT failed, Redis was flushed,
   * or a worker died mid-job. Called by the scheduled maintenance job.
   */
  async requeueStale(): Promise<number> {
    const stale = await this.repo.findStale(
      this.clock.now(),
      STALE_PENDING_MS,
      STALE_PROCESSING_MS,
    );
    let queued = 0;
    for (const row of stale) {
      if (await this.queueImport(row.id)) queued++;
    }
    if (queued > 0)
      this.logger.warn(`Re-queued ${queued} stale image import(s)`);
    return queued;
  }

  /** Adds the outbox message inside the caller's transaction (see ImageImportRequestedHandler). */
  private async requestImport(tx: Transaction, imageId: string): Promise<void> {
    // The relay delivers later, outside this request: carry the trace context along in the
    // message headers (W3C traceparent), so the worker's spans join the request's trace.
    const headers: Record<string, string> = {};
    propagation.inject(context.active(), headers);
    await this.outbox.add(tx, {
      topic: IMAGE_IMPORT_REQUESTED,
      key: imageId,
      payload: { imageId },
      headers,
    });
  }

  /**
   * Adds the import job with BullMQ deduplication: while a job for this image is waiting,
   * delayed between retries or running, another add is a no-op — atomically, inside Redis.
   * Each add gets a fresh job id; when the add is deduplicated BullMQ returns the existing
   * job instead, so comparing ids tells whether this call queued anything.
   * @returns false when a job for this image was already queued or running
   */
  async queueImport(
    imageId: string,
    extra: Pick<ImageImportJobData, 'force'> = {},
  ): Promise<boolean> {
    const jobId = `${imageId}-${randomUUID()}`;
    const job = await this.queue.add(
      IMAGE_IMPORT_JOB,
      { imageId, ...extra },
      { jobId, deduplication: { id: importDedupId(imageId) } },
    );
    return job.id === jobId;
  }
}
