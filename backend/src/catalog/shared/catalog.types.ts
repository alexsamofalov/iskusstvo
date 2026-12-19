import type { Names } from '../../db/schema/index.js';

/** The fallback locale: every lookup has an English name, translations fall back to it. */
export const FALLBACK_LOCALE = 'en';

/** A lookup row (style, country, keyword, profession); its label is picked per locale later. */
export interface Term {
  slug: string;
  names: Names;
}

/** A keyword with its weight in one work (painting, track, novel, poem). */
export interface WeightedTerm extends Term {
  weight: number;
}

export interface CatalogLanguage {
  code: string;
  names: Names;
}

export interface Page<T> {
  items: T[];
  hasNextPage: boolean;
}

export interface ListArgs<F> {
  first: number;
  /** The id of the last item of the previous page. */
  after?: string;
  filter?: F;
  locale: string;
}
