import { foldName } from './sources/gutenberg-index.js';

/**
 * A person's surname, folded, from either way of writing a name: "Maude, Aylmer" (catalogs)
 * or "Aylmer Maude" (Wikisource, Wikidata).
 */
export function surnameOf(name: string): string {
  const folded = name.includes(',')
    ? foldName(name.split(',')[0]!)
    : foldName(name).split(' ').at(-1)!;
  return folded ?? '';
}

/**
 * One edition per work and translators, whichever source has it: the work (its Wikidata id,
 * else its kind and title key) and the translators' surnames.
 */
export const editionKey = (work: string, translators: readonly string[]) =>
  `${work}|${translators.map(surnameOf).toSorted().join(';')}`;
