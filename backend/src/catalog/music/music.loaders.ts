import { Injectable } from '@nestjs/common';
import type { CatalogLanguage } from '../shared/catalog.types.js';
import { batch, RequestLoaders } from '../shared/request-loaders.js';
import {
  MusicRepository,
  type LocalizedAlbum,
  type LocalizedTrack,
} from './music.repository.js';

function createMusicLoaders(repo: MusicRepository, locale: string) {
  return {
    /** Keyed by artist id. */
    byArtist: batch<LocalizedTrack[]>(
      (ids) => repo.tracksByArtist(ids, locale),
      [],
    ),
    byId: batch<LocalizedTrack | null>(
      (ids) => repo.tracksById(ids, locale),
      null,
    ),
    /** Keyed by album id. */
    byAlbum: batch<LocalizedTrack[]>(
      (ids) => repo.tracksByAlbum(ids, locale),
      [],
    ),
    albums: batch<LocalizedAlbum | null>(
      (ids) => repo.albumsById(ids, locale),
      null,
    ),
    languages: batch<CatalogLanguage[]>(
      (ids) => repo.languagesByTrack(ids),
      [],
    ),
  };
}

@Injectable()
export class MusicLoaders extends RequestLoaders<
  ReturnType<typeof createMusicLoaders>
> {
  constructor(private readonly repo: MusicRepository) {
    super();
  }

  protected create(locale: string) {
    return createMusicLoaders(this.repo, locale);
  }
}
