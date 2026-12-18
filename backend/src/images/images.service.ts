import { InjectQueue } from '@nestjs/bullmq';
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Outbox } from '@nestjs/outbox';
import {
  InjectDisk,
  type StorageDisk,
  type StorageSignedUpload,
} from '@nestjs/storage';
import { context, propagation } from '@opentelemetry/api';
import type { Queue } from 'bullmq';
import type { Env } from '../config/env.js';
import type { Transaction } from '../db/db.module.js';
import type { ImageUpload } from '../db/schema.js';
import {
  ABANDONED_UPLOAD_GRACE_MS,
  CLOCK,
  IMAGE_IMPORT_JOB,
  IMAGE_IMPORT_QUEUE,
  IMAGE_IMPORT_REQUESTED,
  importDedupId,
  STALE_PENDING_MS,
  STALE_PROCESSING_MS,
  type Clock,
  type ImageImportJobData,
  UPLOAD_CONTENT_TYPES,
  uploadKey,
} from './images.constants.js';
import { RAW_DISK, UPLOAD_SIGNER_DISK } from '../storage/storage.config.js';
import { ImagesRepository, type ListCursor } from './images.repository.js';
import { normalizeImageUrl } from './url-normalize.js';

export interface EnqueueResult {
  image: ImageUpload;
  /** A new row was inserted (the URL was not known before). */
  created: boolean;
  /** This call requested an import (the job reaches the queue through the outbox). */
  queued: boolean;
}

export interface CreateUploadResult {
  image: ImageUpload;
  /** Hand it to the client: `PUT url` with exactly these headers and the file as the body. */
  upload: StorageSignedUpload;
}

/** A requested upload the pipeline can't accept (wrong type or size). */
export class InvalidUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidUploadError';
  }
}

/** completeUpload was called before the file reached storage. */
export class UploadNotReceivedError extends Error {
  constructor(id: string) {
    super(`The file for image ${id} has not been uploaded yet`);
    this.name = 'UploadNotReceivedError';
  }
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
    @InjectDisk(UPLOAD_SIGNER_DISK) private readonly uploadSigner: StorageDisk,
    @InjectDisk(RAW_DISK) private readonly rawDisk: StorageDisk,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Registers a source URL and queues its import. Idempotent: the same (normalized) URL never
   * creates a second row or download. A `failed` image is retried only with `retryFailed`.
   * @throws InvalidImageUrlError for malformed / non-http(s) URLs
   */
  async enqueueImport(
    url: string,
    options: { retryFailed?: boolean } = {},
  ): Promise<EnqueueResult> {
    const originalUrl = normalizeImageUrl(url);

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

  /**
   * Step 1 of a client upload: creates the row and a presigned URL the client PUTs the file
   * to, straight to storage (the API never handles the bytes). The signature fixes the
   * content type and the exact size, so storage itself refuses anything else.
   * @throws InvalidUploadError for an unsupported type or a size out of range
   */
  async createUpload(file: {
    contentType: string;
    size: number;
  }): Promise<CreateUploadResult> {
    const { image, contentType } = await this.newUpload(file);
    const upload = await this.uploadSigner.signedUpload(uploadKey(image.id), {
      contentType,
      contentLength: file.size,
      expiresIn: `${this.config.get('IMAGE_UPLOAD_URL_TTL_SEC', { infer: true })}s`,
    });
    return { image, upload };
  }

  /**
   * Uploads a file this process already holds (the CLI): stores it where a client upload
   * lands, then completes it — the same path as createUpload + PUT + completeUpload.
   * @throws InvalidUploadError for an unsupported type or a size out of range
   */
  async uploadFile(
    body: Buffer,
    contentType: string,
  ): Promise<{ image: ImageUpload; queued: boolean }> {
    const { image, contentType: type } = await this.newUpload({
      contentType,
      size: body.length,
    });
    await this.rawDisk.put(uploadKey(image.id), body, { contentType: type });
    const completed = await this.completeUpload(image.id);
    if (!completed) throw new Error(`Upload ${image.id} disappeared`);
    return completed;
  }

  /** Validates a requested upload and creates its row. */
  private async newUpload(file: {
    contentType: string;
    size: number;
  }): Promise<{ image: ImageUpload; contentType: string }> {
    const contentType = file.contentType.trim().toLowerCase();
    if (!(UPLOAD_CONTENT_TYPES as readonly string[]).includes(contentType)) {
      throw new InvalidUploadError(
        `Unsupported content type "${file.contentType}" (allowed: ${UPLOAD_CONTENT_TYPES.join(', ')})`,
      );
    }
    const maxBytes = this.config.get('IMAGE_IMPORT_MAX_BYTES', { infer: true });
    if (!Number.isInteger(file.size) || file.size < 1 || file.size > maxBytes) {
      throw new InvalidUploadError(
        `Size must be between 1 byte and ${Math.round(maxBytes / 1024 / 1024)} MB`,
      );
    }

    return { image: await this.repo.insertUpload(), contentType };
  }

  /**
   * Step 2 of a client upload: the client says the file is there; its import is queued (row
   * and outbox message in one transaction, as for URL imports). Idempotent: once queued,
   * further calls change nothing. Also retries a failed upload whose file is still stored.
   * @returns undefined when the id is not an upload
   * @throws UploadNotReceivedError when the file is not in storage (yet)
   */
  async completeUpload(
    id: string,
  ): Promise<{ image: ImageUpload; queued: boolean } | undefined> {
    const row = await this.repo.findById(id);
    if (row?.source !== 'upload') return undefined;
    if (row.status !== 'awaiting_upload' && row.status !== 'failed') {
      return { image: row, queued: false };
    }

    if (!(await this.rawDisk.exists(uploadKey(id)))) {
      throw new UploadNotReceivedError(id);
    }
    const queued = await this.repo.transaction(async (tx) => {
      const updated = await this.repo.markUploaded(id, tx);
      if (updated) await this.requestImport(tx, id);
      return updated;
    });
    if (!queued) {
      // A concurrent call got there first.
      return { image: (await this.repo.findById(id)) ?? row, queued: false };
    }
    this.outbox.notify();
    return { image: queued, queued: true };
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

  /**
   * Removes uploads whose file never arrived (or was never confirmed): the row, and the file
   * if a client sent it but never called completeImageUpload. Called by the maintenance job.
   */
  async discardAbandonedUploads(): Promise<number> {
    const ttlMs =
      this.config.get('IMAGE_UPLOAD_URL_TTL_SEC', { infer: true }) * 1000;
    const before = new Date(
      this.clock.now().getTime() - ttlMs - ABANDONED_UPLOAD_GRACE_MS,
    );
    let discarded = 0;
    for (const id of await this.repo.findAbandonedUploads(before)) {
      if (!(await this.repo.deleteAwaitingUpload(id))) continue; // completed meanwhile
      discarded++;
      try {
        await this.rawDisk.delete(uploadKey(id)); // a key that doesn't exist is fine
      } catch (error) {
        this.logger.warn(
          `Upload ${id}: file could not be deleted (${(error as Error).message})`,
        );
      }
    }
    if (discarded > 0)
      this.logger.log(`Discarded ${discarded} abandoned upload(s)`);
    return discarded;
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
