import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../../db/db.module.js';
import {
  audioUploads,
  documentUploads,
  imageUploads,
  type AudioUpload,
  type DocumentUpload,
  type ImageUpload,
} from '../../db/schema/index.js';

/** The imported files catalog rows point to (cover, picture, mp3, pdf), by id. */
@Injectable()
export class MediaRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async imagesById(ids: readonly string[]): Promise<Map<string, ImageUpload>> {
    const rows = await this.db
      .select()
      .from(imageUploads)
      .where(inArray(imageUploads.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row]));
  }

  async audiosById(ids: readonly string[]): Promise<Map<string, AudioUpload>> {
    const rows = await this.db
      .select()
      .from(audioUploads)
      .where(inArray(audioUploads.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row]));
  }

  async documentsById(
    ids: readonly string[],
  ): Promise<Map<string, DocumentUpload>> {
    const rows = await this.db
      .select()
      .from(documentUploads)
      .where(inArray(documentUploads.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row]));
  }
}
