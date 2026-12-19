import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import {
  DRIZZLE,
  type Database,
  type DbExecutor,
  type Transaction,
} from '../db/db.module.js';
import { documentUploads, type DocumentUpload } from '../db/schema/index.js';
import type { DocumentInfo } from './document-probe.js';

export interface ReadyDocumentData extends DocumentInfo {
  contentSha256: string;
  sizeBytes: number;
  file: string;
}

const MAX_ERROR_LENGTH = 1000;

@Injectable()
export class DocumentRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Runs `work` in one database transaction (commit on success, rollback on throw). */
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  /** Inserts a new pending row; returns undefined when the URL already exists (unique index). */
  async insertIfAbsent(
    originalUrl: string,
    db: DbExecutor = this.db,
  ): Promise<DocumentUpload | undefined> {
    const [row] = await db
      .insert(documentUploads)
      .values({ originalUrl })
      .onConflictDoNothing({ target: documentUploads.originalUrl })
      .returning();
    return row;
  }

  async findById(id: string): Promise<DocumentUpload | undefined> {
    return this.db.query.documentUploads.findFirst({
      where: eq(documentUploads.id, id),
    });
  }

  async findByIds(ids: readonly string[]): Promise<DocumentUpload[]> {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(documentUploads)
      .where(inArray(documentUploads.id, [...ids]));
  }

  async findByUrl(originalUrl: string): Promise<DocumentUpload | undefined> {
    return this.db.query.documentUploads.findFirst({
      where: eq(documentUploads.originalUrl, originalUrl),
    });
  }

  /** failed → pending; returns the row only if it was failed. */
  async resetFailed(
    id: string,
    db: DbExecutor = this.db,
  ): Promise<DocumentUpload | undefined> {
    const [row] = await db
      .update(documentUploads)
      .set({ status: 'pending', error: null })
      .where(
        and(eq(documentUploads.id, id), eq(documentUploads.status, 'failed')),
      )
      .returning();
    return row;
  }

  async markProcessing(id: string): Promise<void> {
    await this.db
      .update(documentUploads)
      .set({ status: 'processing', error: null })
      .where(eq(documentUploads.id, id));
  }

  async markReady(id: string, data: ReadyDocumentData): Promise<void> {
    await this.db
      .update(documentUploads)
      .set({ ...data, status: 'ready', error: null })
      .where(eq(documentUploads.id, id));
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.db
      .update(documentUploads)
      .set({ status: 'failed', error: error.slice(0, MAX_ERROR_LENGTH) })
      .where(eq(documentUploads.id, id));
  }
}
