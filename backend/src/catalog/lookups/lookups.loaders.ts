import { Injectable } from '@nestjs/common';
import type {
  CatalogLanguage,
  Term,
  WeightedTerm,
} from '../shared/catalog.types.js';
import type { TermLink, WorkKind } from '../shared/links.js';
import { batch, keyed, RequestLoaders } from '../shared/request-loaders.js';
import { LookupsRepository, type MuseumRow } from './lookups.repository.js';

function createLookupsLoaders(repo: LookupsRepository) {
  return {
    /** The lookup rows linked to each owner, one loader per link. */
    terms: keyed((kind: TermLink) =>
      batch<Term[]>((ids) => repo.termsBy(kind, ids), []),
    ),
    /** The weighted keywords of each work, one loader per kind of work. */
    keywords: keyed((kind: WorkKind) =>
      batch<WeightedTerm[]>((ids) => repo.keywordsBy(kind, ids), []),
    ),
    /** Keyed by style slug: styles reach the API as lookup rows, without their ids. */
    styleArtTypes: batch<Term[]>((slugs) => repo.artTypesByStyle(slugs), []),
    /** Keyed by museum id. */
    museums: batch<MuseumRow | null>((ids) => repo.museumsById(ids), null),
    /** Keyed by ISO code. */
    languages: batch<CatalogLanguage | null>(
      (codes) => repo.languagesByCode(codes),
      null,
    ),
  };
}

@Injectable()
export class LookupsLoaders extends RequestLoaders<
  ReturnType<typeof createLookupsLoaders>
> {
  constructor(private readonly repo: LookupsRepository) {
    super();
  }

  protected create() {
    return createLookupsLoaders(this.repo);
  }
}
