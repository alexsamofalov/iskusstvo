import { InjectQueue } from '@nestjs/bullmq';
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Outbox } from '@nestjs/outbox';
import { context, propagation } from '@opentelemetry/api';
import type { Queue } from 'bullmq';
import type { Transaction } from '../db/db.module.js';
import type { DocumentUpload } from '../db/schema/index.js';
import { StorageSource } from '../uploads/storage-source.js';
import { normalizeSourceUrl } from '../uploads/url-normalize.js';
import {
  DOCUMENT_IMPORT_JOB,
  DOCUMENT_IMPORT_QUEUE,
  DOCUMENT_IMPORT_REQUESTED,
  documentDedupId,
  type DocumentImportJobData,
} from './document.constants.js';
import { DocumentRepository } from './document.repository.js';

export interface DocumentEnqueueResult {
  document: DocumentUpload;
  /** A new row was inserted (the URL was not known before). */
  created: boolean;
  /** This call requested an import (the job reaches the queue through the outbox). */
  queued: boolean;
}

/**
 * The single entry point for importing book files (pdf, epub), the same flow as ImagesService: the row and
 * its "queue the import" outbox message commit together; the worker does the rest.
 */
@Injectable()
export class DocumentService {
  constructor(
    private readonly repo: DocumentRepository,
    @InjectQueue(DOCUMENT_IMPORT_QUEUE)
    private readonly queue: Queue<DocumentImportJobData>,
    private readonly outbox: Outbox<Transaction>,
    private readonly storageSource: StorageSource,
  ) {}

  /**
   * Registers a source URL and queues its import. Idempotent: the same (normalized) URL never
   * creates a second row or download. A `failed` file is retried only with `retryFailed`.
   * A URL of a file in our bucket's raw/ area is stored in one canonical form.
   * @throws InvalidSourceUrlError for malformed / non-http(s) URLs
   */
  async enqueueImport(
    url: string,
    options: { retryFailed?: boolean } = {},
  ): Promise<DocumentEnqueueResult> {
    const normalized = normalizeSourceUrl(url);
    const storedKey = this.storageSource.rawKeyOf(normalized);
    const originalUrl =
      storedKey === undefined
        ? normalized
        : this.storageSource.canonicalUrl(storedKey);

    const inserted = await this.repo.transaction(async (tx) => {
      const row = await this.repo.insertIfAbsent(originalUrl, tx);
      if (row) await this.requestImport(tx, row.id);
      return row;
    });
    if (inserted) {
      this.outbox.notify();
      return { document: inserted, created: true, queued: true };
    }

    const existing = await this.repo.findByUrl(originalUrl);
    if (!existing)
      throw new Error(`Document for ${originalUrl} disappeared during enqueue`);

    if (existing.status === 'failed' && options.retryFailed) {
      const reset = await this.repo.transaction(async (tx) => {
        const row = await this.repo.resetFailed(existing.id, tx);
        if (row) await this.requestImport(tx, row.id);
        return row;
      });
      if (reset) {
        this.outbox.notify();
        return { document: reset, created: false, queued: true };
      }
    }
    return { document: existing, created: false, queued: false };
  }

  findById(id: string): Promise<DocumentUpload | undefined> {
    return this.repo.findById(id);
  }

  /** Adds the outbox message inside the caller's transaction, with the trace context. */
  private async requestImport(
    tx: Transaction,
    documentId: string,
  ): Promise<void> {
    const headers: Record<string, string> = {};
    propagation.inject(context.active(), headers);
    await this.outbox.add(tx, {
      topic: DOCUMENT_IMPORT_REQUESTED,
      key: documentId,
      payload: { documentId },
      headers,
    });
  }

  /**
   * Adds the job with BullMQ deduplication (see ImagesService.queueImport).
   * @returns false when a job for this file was already queued or running
   */
  async queueImport(documentId: string): Promise<boolean> {
    const jobId = `${documentId}-${randomUUID()}`;
    const job = await this.queue.add(
      DOCUMENT_IMPORT_JOB,
      { documentId },
      { jobId, deduplication: { id: documentDedupId(documentId) } },
    );
    return job.id === jobId;
  }
}
