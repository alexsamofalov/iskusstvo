import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import type { ImageUpload } from '../../db/schema.js';
import {
  CatalogRepository,
  type CatalogLanguage,
  type LocalizedArtist,
  type LocalizedPainting,
  type Term,
  type TermLink,
  type WeightedTerm,
} from '../catalog.repository.js';

/** One loader per batched repository method; lists come back in the order of the keys. */
function batch<V>(
  load: (ids: readonly string[]) => Promise<Map<string, V>>,
  missing: V,
): DataLoader<string, V> {
  return new DataLoader(async (ids) => {
    const found = await load(ids);
    return ids.map((id) => found.get(id) ?? missing);
  });
}

function createLoaders(repo: CatalogRepository, locale: string) {
  const terms = (kind: TermLink) =>
    batch<Term[]>((ids) => repo.termsBy(kind, ids), []);
  return {
    artistStyles: terms('artistStyles'),
    artistCountries: terms('artistCountries'),
    artistKeywords: terms('artistKeywords'),
    artistProfessions: terms('artistProfessions'),
    paintingStyles: terms('paintingStyles'),
    paintingKeywords: batch<WeightedTerm[]>(
      (ids) => repo.keywordsByPainting(ids),
      [],
    ),
    artistLanguages: batch<CatalogLanguage[]>(
      (ids) => repo.languagesByArtist(ids),
      [],
    ),
    artistImages: batch<ImageUpload[]>((ids) => repo.imagesByArtist(ids), []),
    artistPaintings: batch<LocalizedPainting[]>(
      (ids) => repo.paintingsByArtist(ids, locale),
      [],
    ),
    paintingArtists: batch<LocalizedArtist[]>(
      (ids) => repo.artistsByPainting(ids, locale),
      [],
    ),
    images: batch<ImageUpload | null>((ids) => repo.imagesById(ids), null),
    /** Keyed by style slug: styles reach the API as lookup rows, without their ids. */
    styleArtTypes: batch<Term[]>((slugs) => repo.artTypesByStyle(slugs), []),
  };
}

export type CatalogLoaderSet = ReturnType<typeof createLoaders>;

/**
 * DataLoaders for the nested fields of artists, paintings and styles. A page of 20 artists with their
 * styles is 2 queries, not 21: every `load(id)` in one tick becomes one batched query.
 *
 * Loaders cache, so they live for one request: kept per GraphQL context object (a new one per
 * request) and per locale (one query can ask for two locales through aliases). The WeakMap lets
 * them go with the request; the service itself stays a singleton.
 */
@Injectable()
export class CatalogLoaders {
  private readonly perRequest = new WeakMap<
    object,
    Map<string, CatalogLoaderSet>
  >();

  constructor(private readonly repo: CatalogRepository) {}

  for(context: object, locale: string): CatalogLoaderSet {
    let byLocale = this.perRequest.get(context);
    if (!byLocale) {
      byLocale = new Map();
      this.perRequest.set(context, byLocale);
    }
    let loaders = byLocale.get(locale);
    if (!loaders) {
      loaders = createLoaders(this.repo, locale);
      byLocale.set(locale, loaders);
    }
    return loaders;
  }
}
