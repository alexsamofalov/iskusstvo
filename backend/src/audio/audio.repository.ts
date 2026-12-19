import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import {
  DRIZZLE,
  type Database,
  type DbExecutor,
  type Transaction,
} from '../db/db.module.js';
import { audioUploads, type AudioUpload } from '../db/schema/index.js';
import type { Mp3Info } from './audio-probe.js';

export interface ReadyAudioData extends Mp3Info {
  contentSha256: string;
  sizeBytes: number;
  audio: string;
}

const MAX_ERROR_LENGTH = 1000;

@Injectable()
export class AudioRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Runs `work` in one database transaction (commit on success, rollback on throw). */
  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  /** Inserts a new pending row; returns undefined when the URL already exists (unique index). */
  async insertIfAbsent(
    originalUrl: string,
    db: DbExecutor = this.db,
  ): Promise<AudioUpload | undefined> {
    const [row] = await db
      .insert(audioUploads)
      .values({ originalUrl })
      .onConflictDoNothing({ target: audioUploads.originalUrl })
      .returning();
    return row;
  }

  async findById(id: string): Promise<AudioUpload | undefined> {
    return this.db.query.audioUploads.findFirst({
      where: eq(audioUploads.id, id),
    });
  }

  async findByIds(ids: readonly string[]): Promise<AudioUpload[]> {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(audioUploads)
      .where(inArray(audioUploads.id, [...ids]));
  }

  async findByUrl(originalUrl: string): Promise<AudioUpload | undefined> {
    return this.db.query.audioUploads.findFirst({
      where: eq(audioUploads.originalUrl, originalUrl),
    });
  }

  /** failed → pending; returns the row only if it was failed. */
  async resetFailed(
    id: string,
    db: DbExecutor = this.db,
  ): Promise<AudioUpload | undefined> {
    const [row] = await db
      .update(audioUploads)
      .set({ status: 'pending', error: null })
      .where(and(eq(audioUploads.id, id), eq(audioUploads.status, 'failed')))
      .returning();
    return row;
  }

  async markProcessing(id: string): Promise<void> {
    await this.db
      .update(audioUploads)
      .set({ status: 'processing', error: null })
      .where(eq(audioUploads.id, id));
  }

  async markReady(id: string, data: ReadyAudioData): Promise<void> {
    await this.db
      .update(audioUploads)
      .set({ ...data, status: 'ready', error: null })
      .where(eq(audioUploads.id, id));
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.db
      .update(audioUploads)
      .set({ status: 'failed', error: error.slice(0, MAX_ERROR_LENGTH) })
      .where(eq(audioUploads.id, id));
  }
}
