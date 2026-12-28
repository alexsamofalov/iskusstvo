import { Injectable } from '@nestjs/common';
import { batch, RequestLoaders } from '../shared/request-loaders.js';
import {
  PaintingsRepository,
  type LocalizedPainting,
} from './paintings.repository.js';

function createPaintingsLoaders(repo: PaintingsRepository, locale: string) {
  return {
    /** Keyed by artist id. */
    byArtist: batch<LocalizedPainting[]>(
      (ids) => repo.paintingsByArtist(ids, locale),
      [],
    ),
    byId: batch<LocalizedPainting | null>(
      (ids) => repo.paintingsById(ids, locale),
      null,
    ),
  };
}

@Injectable()
export class PaintingsLoaders extends RequestLoaders<
  ReturnType<typeof createPaintingsLoaders>
> {
  constructor(private readonly repo: PaintingsRepository) {
    super();
  }

  protected create(locale: string) {
    return createPaintingsLoaders(this.repo, locale);
  }
}
