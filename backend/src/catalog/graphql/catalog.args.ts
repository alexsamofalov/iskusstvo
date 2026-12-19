import { GraphQLError } from 'graphql';
import { FALLBACK_LOCALE } from '../shared/catalog.types.js';
import { decodeIdCursor, encodeIdCursor, LOCALE_RE } from './catalog.mapper.js';

export const MAX_PAGE_SIZE = 100;

/** The `locale` argument every catalog query takes. */
export const LOCALE_ARG = {
  type: () => String,
  defaultValue: FALLBACK_LOCALE,
  description: 'ISO 639-1 code for names and texts; English is the fallback',
} as const;

export function badInput(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

export function checkLocale(locale: string): string {
  if (!LOCALE_RE.test(locale))
    badInput('locale must be an ISO 639 code such as "en" or "ru"');
  return locale;
}

/** Validates `first` / `after`; returns the id to continue after. */
export function pageArgs(
  first: number,
  after: string | null | undefined,
): string | undefined {
  if (first < 1 || first > MAX_PAGE_SIZE)
    badInput(`first must be between 1 and ${MAX_PAGE_SIZE}`);
  if (!after) return undefined;
  return decodeIdCursor(after) ?? badInput('Invalid cursor');
}

/** A Relay connection from a page of items. */
export function toConnection<T extends { id: string }>(
  items: T[],
  hasNextPage: boolean,
) {
  const edges = items.map((node) => ({
    cursor: encodeIdCursor(node.id),
    node,
  }));
  return {
    edges,
    pageInfo: { hasNextPage, endCursor: edges.at(-1)?.cursor ?? null },
  };
}
