import type { ImageLicense, Names } from '../db/schema/index.js';

/**
 * What a source says about a painting, in one shape for every source. A scraper only maps its
 * records to these types; the ingest service decides how they merge into the catalog.
 */

/** Texts by locale ("en", "ru"…); locales the catalog doesn't know are dropped on ingest. */
export type Localized = Partial<Record<string, string>>;

/** One record of a source: a Wikidata item, a Met object, an AIC artwork… */
export interface SourceRecord {
  /** wikidata, met, artic, cleveland, rijksmuseum, nga… */
  source: string;
  externalId: string;
  url?: string;
}

/** A lookup value (style, keyword, country, museum): matched by Wikidata id, else by slug. */
export interface TermRef {
  wikidataId?: string;
  /** Defaults to the slug of the English name. */
  slug?: string;
  names: Names;
  /** Countries only: ISO 3166-1 alpha-2, matched before the slug. */
  isoCode?: string;
}

export interface KeywordRef extends TermRef {
  /** 1 (ordinary) to 10 (the most telling): a genre weighs more than a depicted cup. */
  weight: number;
}

export interface MuseumRef extends TermRef {
  country?: TermRef;
}

export interface ArtistRef {
  wikidataId?: string;
  names?: Localized;
}

/** An image the source offers, with its reuse terms. Only pd and cc0 are ever imported. */
export interface ImageRef {
  url: string;
  license: ImageLicense;
  credit?: string;
  pageUrl?: string;
}

export interface YearsRef {
  from: number;
  to: number;
  circa?: boolean;
}

export interface ScrapedPainting {
  /** The record this came from. */
  record: SourceRecord;
  /** The same painting's ids in other sources (Wikidata knows the Met's object id…). */
  sameAs?: SourceRecord[];
  wikidataId?: string;
  titles: Localized;
  descriptions?: Localized;
  /** "Oil on canvas", by locale. */
  media?: Localized;
  years?: YearsRef;
  widthCm?: number;
  heightCm?: number;
  museum?: MuseumRef;
  inventoryNumber?: string;
  /** Who painted it, besides the painter being scraped (always credited first). */
  artists?: ArtistRef[];
  styles?: TermRef[];
  keywords?: KeywordRef[];
  image?: ImageRef;
}

/** A painter as the scrapers look them up. */
export interface PainterRef {
  artistId: string;
  slug: string;
  wikidataId: string | null;
  /** By locale; at least the slug-derived English name. */
  names: Localized;
  birthYear: number | null;
  deathYear: number | null;
  /** The painter's ids in sources: ulan, met, artic… (from artist_sources). */
  sourceIds: Partial<Record<string, string>>;
}

/** One page of a painter's paintings; `next` continues it (opaque to everything but the source). */
export interface SourcePage {
  items: ScrapedPainting[];
  next?: string;
}
