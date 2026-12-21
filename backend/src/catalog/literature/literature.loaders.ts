import { Injectable } from '@nestjs/common';
import { batch, keyed, RequestLoaders } from '../shared/request-loaders.js';
import {
  LiteratureRepository,
  type LiteraryKind,
  type LocalizedWork,
  type PoemTextRow,
} from './literature.repository.js';

function createLiteratureLoaders(repo: LiteratureRepository, locale: string) {
  return {
    /** The same loaders for novels and for poems. */
    works: keyed((kind: LiteraryKind) => ({
      /** Keyed by artist id. */
      byArtist: batch<LocalizedWork[]>(
        (ids) => repo.worksByArtist(kind, ids, locale),
        [],
      ),
      byId: batch<LocalizedWork | null>(
        (ids) => repo.worksById(kind, ids, locale),
        null,
      ),
    })),
    /** The texts of each poem; one loader per language asked for ('' for all). */
    poemTexts: keyed((language: string) =>
      batch<PoemTextRow[]>(
        (ids) => repo.textsByPoem(ids, language || undefined),
        [],
      ),
    ),
  };
}

@Injectable()
export class LiteratureLoaders extends RequestLoaders<
  ReturnType<typeof createLiteratureLoaders>
> {
  constructor(private readonly repo: LiteratureRepository) {
    super();
  }

  protected create(locale: string) {
    return createLiteratureLoaders(this.repo, locale);
  }
}
