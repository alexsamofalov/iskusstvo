import { Processor, WorkerHost } from '@nestjs/bullmq';
import { createHash } from 'node:crypto';
import { Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDisk, type StorageDisk } from '@nestjs/storage';
import type { Job } from 'bullmq';
import type { Env } from '../config/env.js';
import type { DocumentFormat } from '../db/schema.js';
import { HostRateLimiter } from '../images/host-rate-limiter.js';
import { StoredFileNotFoundError } from '../images/image-import.processor.js';
import { PUBLIC_CACHE_CONTROL } from '../images/images.constants.js';
import { DownloadError } from '../images/safe-download.js';
import { StorageSource } from '../images/storage-source.js';
import {
  failJob,
  readRawFile,
  waitForHostSlot,
} from '../uploads/import-worker.js';
import { PUBLIC_DISK, RAW_DISK } from '../storage/storage.config.js';
import { InvalidDocumentError, probeDocument } from './document-probe.js';
import { DocumentDownloader } from './document-downloader.js';
import {
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_IMPORT_QUEUE,
  documentKey,
  type DocumentImportJobData,
} from './document.constants.js';
import { DocumentRepository } from './document.repository.js';

export type DocumentJobResult =
  | { status: 'ready'; format: DocumentFormat; pageCount: number | null }
  | { status: 'skipped'; reason: 'missing' | 'already-ready' };

/**
 * Fetches the book file (downloaded, or read from our bucket's raw/ area), tells a pdf from an
 * epub by its bytes, stores it as it is on the public disk under a content-versioned key, and
 * marks the row ready with its format and, for a pdf, its page count. A retry writes the same key (same bytes), so it is
 * always safe. A file from raw/ is left where it is.
 */
@Processor(DOCUMENT_IMPORT_QUEUE)
export class DocumentImportProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(DocumentImportProcessor.name);

  constructor(
    private readonly repo: DocumentRepository,
    private readonly downloader: DocumentDownloader,
    @InjectDisk(PUBLIC_DISK) private readonly publicDisk: StorageDisk,
    @InjectDisk(RAW_DISK) private readonly rawDisk: StorageDisk,
    private readonly config: ConfigService<Env, true>,
    private readonly hostLimiter: HostRateLimiter,
    private readonly storageSource: StorageSource,
  ) {
    super();
  }

  onApplicationBootstrap(): void {
    this.worker.concurrency = this.config.get('DOCUMENT_WORKER_CONCURRENCY', {
      infer: true,
    });
  }

  async process(
    job: Job<DocumentImportJobData>,
    token?: string,
  ): Promise<DocumentJobResult> {
    const { documentId } = job.data;
    const row = await this.repo.findById(documentId);
    if (!row) return { status: 'skipped', reason: 'missing' };
    if (row.status === 'ready')
      return { status: 'skipped', reason: 'already-ready' };

    const storedKey = this.storageSource.rawKeyOf(row.originalUrl);
    if (storedKey === undefined)
      await waitForHostSlot(job, token, row.originalUrl, this.hostLimiter);
    await this.repo.markProcessing(documentId);
    try {
      const body =
        storedKey === undefined
          ? (await this.downloader.download(row.originalUrl)).body
          : await readRawFile(
              this.rawDisk,
              storedKey,
              this.config.get('DOCUMENT_IMPORT_MAX_BYTES', { infer: true }),
              (max) =>
                new InvalidDocumentError(
                  `Book file is larger than ${Math.round(max / 1024 / 1024)} MB`,
                ),
            );
      const info = await probeDocument(body);
      const key = documentKey(documentId, body, info.format);
      await this.publicDisk.put(key, body, {
        contentType: DOCUMENT_CONTENT_TYPES[info.format],
        cacheControl: PUBLIC_CACHE_CONTROL,
      });
      await this.repo.markReady(documentId, {
        ...info,
        contentSha256: createHash('sha256').update(body).digest('hex'),
        sizeBytes: body.length,
        file: key,
      });
      const pages = info.pageCount === null ? '' : `, ${info.pageCount} pages`;
      this.logger.log(`Document ${documentId} ready (${info.format}${pages})`);
      return { status: 'ready', ...info };
    } catch (error) {
      return await failJob({
        job,
        error,
        isPermanent: isPermanentDocumentError,
        markFailed: (message) => this.repo.markFailed(documentId, message),
        logger: this.logger,
        label: `Document ${documentId}`,
      });
    }
  }
}

/** Errors another attempt cannot fix. */
export function isPermanentDocumentError(error: unknown): boolean {
  if (error instanceof DownloadError) return !error.retryable;
  return (
    error instanceof InvalidDocumentError ||
    error instanceof StoredFileNotFoundError
  );
}
