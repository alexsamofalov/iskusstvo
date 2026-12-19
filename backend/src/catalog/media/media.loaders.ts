import { Injectable } from '@nestjs/common';
import type {
  AudioUpload,
  DocumentUpload,
  ImageUpload,
} from '../../db/schema/index.js';
import { batch, RequestLoaders } from '../shared/request-loaders.js';
import { MediaRepository } from './media.repository.js';

function createMediaLoaders(repo: MediaRepository) {
  return {
    /** One loader for every image of a request: paintings, covers, book covers. */
    images: batch<ImageUpload | null>((ids) => repo.imagesById(ids), null),
    audios: batch<AudioUpload | null>((ids) => repo.audiosById(ids), null),
    documents: batch<DocumentUpload | null>(
      (ids) => repo.documentsById(ids),
      null,
    ),
  };
}

@Injectable()
export class MediaLoaders extends RequestLoaders<
  ReturnType<typeof createMediaLoaders>
> {
  constructor(private readonly repo: MediaRepository) {
    super();
  }

  protected create() {
    return createMediaLoaders(this.repo);
  }
}
