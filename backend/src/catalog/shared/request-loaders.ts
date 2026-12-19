import DataLoader from 'dataloader';

/** One loader per batched repository method; lists come back in the order of the keys. */
export function batch<V>(
  load: (ids: readonly string[]) => Promise<Map<string, V>>,
  missing: V,
): DataLoader<string, V> {
  return new DataLoader(async (ids) => {
    const found = await load(ids);
    return ids.map((id) => found.get(id) ?? missing);
  });
}

/** Memoizes `create(key)`: one loader per kind of work, per link, per language asked for. */
export function keyed<K, V>(create: (key: K) => V): (key: K) => V {
  const made = new Map<K, V>();
  return (key) => {
    let value = made.get(key);
    if (value === undefined) {
      value = create(key);
      made.set(key, value);
    }
    return value;
  };
}

/**
 * The base of each feature's loaders (ArtistsLoaders, PaintingsLoaders…): DataLoaders for the
 * nested fields of a page. A page of 20 artists with their styles is 2 queries, not 21: every
 * `load(id)` in one tick becomes one batched query.
 *
 * Loaders cache, so they live for one request: kept per GraphQL context object (a new one per
 * request) and per locale (one query can ask for two locales through aliases). The WeakMap lets
 * them go with the request; the provider itself stays a singleton.
 */
export abstract class RequestLoaders<Set> {
  private readonly perRequest = new WeakMap<object, Map<string, Set>>();

  /** Builds the loaders of one request and locale. */
  protected abstract create(locale: string): Set;

  for(context: object, locale: string): Set {
    let byLocale = this.perRequest.get(context);
    if (!byLocale) {
      byLocale = new Map();
      this.perRequest.set(context, byLocale);
    }
    let loaders = byLocale.get(locale);
    if (!loaders) {
      loaders = this.create(locale);
      byLocale.set(locale, loaders);
    }
    return loaders;
  }
}
