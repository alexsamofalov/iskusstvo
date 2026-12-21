import type { PainterRef, SourcePage } from './scraped.js';

/**
 * The one interface every painting scraper implements. A source fetches a painter's paintings
 * a page at a time, most notable first where it can tell, and maps them to ScrapedPainting.
 * Sources never write to the database.
 */
export interface PaintingSource {
  /** Stable name, stored in painting_sources.source: wikidata, met, artic… */
  readonly id: string;
  /** Museums are authoritative for their own objects: their medium, size and number win. */
  readonly authoritative: boolean;
  paintingsBy(painter: PainterRef, cursor?: string): Promise<SourcePage>;
}

/** Multi-provider token: every registered source, in the order they are listed. */
export const PAINTING_SOURCES = Symbol('PAINTING_SOURCES');
