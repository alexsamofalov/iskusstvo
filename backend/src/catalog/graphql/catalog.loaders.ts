import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import type {
  AudioUpload,
  Book,
  DocumentUpload,
  ImageUpload,
} from '../../db/schema.js';
import {
  BooksRepository,
  type BookEntryRow,
  type EditionRow,
} from '../books.repository.js';
import {
  CatalogRepository,
  type CatalogLanguage,
  type LocalizedArtist,
  type LocalizedPainting,
  type Term,
  type TermLink,
  type WeightedTerm,
} from '../catalog.repository.js';
import {
  LiteratureRepository,
  worksOf,
  type LiteraryKind,
  type LocalizedWork,
} from '../literature.repository.js';
import { MusicRepository, type LocalizedTrack } from '../music.repository.js';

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

function createLoaders(
  repo: CatalogRepository,
  music: MusicRepository,
  literature: LiteratureRepository,
  books: BooksRepository,
  locale: string,
) {
  const terms = (kind: TermLink) =>
    batch<Term[]>((ids) => repo.termsBy(kind, ids), []);
  /** The same loaders for novels and for poems. */
  const works = (kind: LiteraryKind) => {
    const editions = new Map<string, DataLoader<string, EditionRow[]>>();
    return {
      styles: terms(worksOf(kind).styles),
      keywords: batch<WeightedTerm[]>(
        (ids) => literature.keywordsByWork(kind, ids),
        [],
      ),
      artists: batch<LocalizedArtist[]>(
        (ids) => repo.artistsByWork(kind, ids, locale),
        [],
      ),
      /** Keyed by artist id. */
      byArtist: batch<LocalizedWork[]>(
        (ids) => literature.worksByArtist(kind, ids, locale),
        [],
      ),
      byId: batch<LocalizedWork | null>(
        (ids) => literature.worksById(kind, ids, locale),
        null,
      ),
      /** The books containing each work; one loader per language asked for. */
      editions(language: string | undefined): DataLoader<string, EditionRow[]> {
        const key = language ?? '';
        let loader = editions.get(key);
        if (!loader) {
          loader = batch<EditionRow[]>(
            (ids) => books.editionsByWork(kind, ids, language),
            [],
          );
          editions.set(key, loader);
        }
        return loader;
      },
    };
  };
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
    artistTracks: batch<LocalizedTrack[]>(
      (ids) => music.tracksByArtist(ids, locale),
      [],
    ),
    trackStyles: terms('musicTrackStyles'),
    trackGenres: terms('musicTrackGenres'),
    trackKeywords: batch<WeightedTerm[]>(
      (ids) => music.keywordsByTrack(ids),
      [],
    ),
    trackLanguages: batch<CatalogLanguage[]>(
      (ids) => music.languagesByTrack(ids),
      [],
    ),
    trackArtists: batch<LocalizedArtist[]>(
      (ids) => repo.artistsByTrack(ids, locale),
      [],
    ),
    audios: batch<AudioUpload | null>((ids) => music.audiosById(ids), null),
    works: { novel: works('novel'), poem: works('poem') },
    bookContents: batch<BookEntryRow[]>((ids) => books.contentsByBook(ids), []),
    bookArtists: batch<LocalizedArtist[]>(
      (ids) => repo.artistsByWork('book', ids, locale),
      [],
    ),
    artistBooks: batch<Book[]>((ids) => books.booksByArtist(ids), []),
    documents: batch<DocumentUpload | null>(
      (ids) => books.documentsById(ids),
      null,
    ),
    /** Keyed by ISO code. */
    languages: batch<CatalogLanguage | null>(
      (codes) => literature.languagesByCode(codes),
      null,
    ),
  };
}

export type CatalogLoaderSet = ReturnType<typeof createLoaders>;

/**
 * DataLoaders for the nested fields of artists, works and styles. A page of 20 artists with their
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

  constructor(
    private readonly repo: CatalogRepository,
    private readonly music: MusicRepository,
    private readonly literature: LiteratureRepository,
    private readonly books: BooksRepository,
  ) {}

  for(context: object, locale: string): CatalogLoaderSet {
    let byLocale = this.perRequest.get(context);
    if (!byLocale) {
      byLocale = new Map();
      this.perRequest.set(context, byLocale);
    }
    let loaders = byLocale.get(locale);
    if (!loaders) {
      loaders = createLoaders(
        this.repo,
        this.music,
        this.literature,
        this.books,
        locale,
      );
      byLocale.set(locale, loaders);
    }
    return loaders;
  }
}
