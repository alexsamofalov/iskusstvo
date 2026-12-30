import { yearRange } from '../shared/graphql/common.mapper.js';
import type { LocalizedWork, PoemTextRow } from './literature.repository.js';
import type { LiteraryWorkModel, PoemTextModel } from './literature.model.js';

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
    imageId: row.imageId,
    locale,
  };
}

export function toPoemTextModel(
  row: PoemTextRow,
  locale: string,
): PoemTextModel {
  return {
    text: row.text,
    isTranslation: !row.isOriginal,
    languageCode: row.languageCode,
    locale,
  };
}
