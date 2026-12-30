import { Injectable } from '@nestjs/common';
import type { ArtistRelation, ImageUpload } from '../../db/schema/index.js';
import type { CatalogLanguage } from '../shared/catalog.types.js';
import type { WorkKind } from '../shared/links.js';
import { batch, keyed, RequestLoaders } from '../shared/request-loaders.js';
import {
  ArtistsRepository,
  type LocalizedArtist,
} from './artists.repository.js';

function createArtistsLoaders(repo: ArtistsRepository, locale: string) {
  return {
    /** The artists of each work, in credit order; one loader per kind of work. */
    byWork: keyed((kind: WorkKind) =>
      batch<LocalizedArtist[]>(
        (ids) => repo.artistsByWork(kind, ids, locale),
        [],
      ),
    ),
    byId: batch<LocalizedArtist | null>(
      (ids) => repo.artistsById(ids, locale),
      null,
    ),
    languages: batch<CatalogLanguage[]>(
      (ids) => repo.languagesByArtist(ids),
      [],
    ),
    images: batch<ImageUpload[]>((ids) => repo.imagesByArtist(ids), []),
    /** Keyed by "teacher:forward", "influence:backward"…: see relatedArtists. */
    related: keyed((key: `${ArtistRelation}:${'forward' | 'backward'}`) => {
      const [kind, direction] = key.split(':') as [ArtistRelation, string];
      return batch<LocalizedArtist[]>(
        (ids) =>
          repo.relatedArtists(kind, direction === 'forward', ids, locale),
        [],
      );
    }),
  };
}

@Injectable()
export class ArtistsLoaders extends RequestLoaders<
  ReturnType<typeof createArtistsLoaders>
> {
  constructor(private readonly repo: ArtistsRepository) {
    super();
  }

  protected create(locale: string) {
    return createArtistsLoaders(this.repo, locale);
  }
}
