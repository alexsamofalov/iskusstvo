import type { MuseumRow } from './lookups.repository.js';
import { pickName, toTermModel } from '../shared/graphql/common.mapper.js';
import type { MuseumModel } from './museum.model.js';

export function toMuseumModel(row: MuseumRow, locale: string): MuseumModel {
  return {
    slug: row.slug,
    name: pickName(row.names, locale),
    country: row.country ? toTermModel(row.country, locale) : null,
    wikidataId: row.wikidataId,
  };
}
