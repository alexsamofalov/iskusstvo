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
    medium: row.medium,
    dimensions:
      row.widthCm === null && row.heightCm === null
        ? null
        : { widthCm: row.widthCm, heightCm: row.heightCm },
    inventoryNumber: row.inventoryNumber,
    wikidataId: row.wikidataId,
    imageId: row.imageId,
    museumId: row.museumId,
    locale,
  };
}
