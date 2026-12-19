import type { Term } from '../shared/catalog.types.js';
import { pickName } from '../shared/graphql/common.mapper.js';
import type { StyleModel } from './style.model.js';

export function toStyleModel(term: Term, locale: string): StyleModel {
  return { slug: term.slug, name: pickName(term.names, locale), locale };
}
