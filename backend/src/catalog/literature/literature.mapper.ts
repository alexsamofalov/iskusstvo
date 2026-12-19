import { yearRange } from '../shared/graphql/common.mapper.js';
import type { LocalizedWork } from './literature.repository.js';
import type { LiteraryWorkModel } from './literature.model.js';

/** A novel or a poem: both GraphQL types have this shape. */
export function toWorkModel(
  row: LocalizedWork,
  locale: string,
): LiteraryWorkModel {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    year: yearRange(row),
    languageCode: row.languageCode,
    locale,
  };
}
