import { yearRange } from '../shared/graphql/common.mapper.js';
import type { LocalizedPainting } from './paintings.repository.js';
import type { PaintingModel } from './painting.model.js';

export function toPaintingModel(
  row: LocalizedPainting,
  locale: string,
): PaintingModel {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    year: yearRange(row),
    imageId: row.imageId,
    locale,
  };
}
